"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createOrg, createSession, destroySession, hashPassword, requireUser, safeNext, tooManyAttempts, verificationRequired, verifyPassword } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isLocale, localeFromHeader, translator, type Locale } from "@/lib/i18n";
import { appUrl } from "@/lib/notify";
import { enqueueEmail } from "@/lib/outbox";
import { consumeUserToken, createUserToken } from "@/lib/tokens";
import { startLoginChallenge } from "@/lib/twofactor";
import { getT } from "@/lib/i18n/server";
import type { FormState } from "./types";

const credentials = z.object({
  email: z.string().trim().toLowerCase().email("err.emailInvalid"),
  password: z.string().min(10, "err.passwordLength").max(200),
  orgName: z.string().trim().max(100).optional(),
});

export async function register(_: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getT();
  if (process.env.ALLOW_SIGNUP === "false") return { error: t("auth.signupClosed") };
  if (formData.get("acceptTerms") !== "on") return { error: t("auth.acceptPrivacy") };
  const parsed = credentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    orgName: formData.get("orgName") || undefined,
  });
  if (!parsed.success) return { error: t(parsed.error.issues[0].message as never) };
  const { email, password, orgName } = parsed.data;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (tooManyAttempts(`register:${ip}`, 10, 60 * 60_000)) return { error: t("auth.tooMany") };
  const [existing] = await sql`select id from users where email = ${email}`;
  if (existing) return { error: t("auth.emailTaken") };
  const cookieLang = (await cookies()).get("lang")?.value;
  const language = isLocale(cookieLang) ? cookieLang : localeFromHeader((await headers()).get("accept-language"));
  const [user] = await sql<{ id: number }[]>`
    insert into users (email, password_hash, language, email_verified_at)
    values (${email}, ${await hashPassword(password)}, ${language}, ${verificationRequired() ? null : new Date()})
    returning id`;
  if (verificationRequired()) await sendVerificationEmail(user.id, email, language);
  const next = safeNext(formData.get("next"));
  if (!next?.startsWith("/invite/")) {
    // invited users join an existing organization instead of getting their own
    const orgId = await createOrg(user.id, orgName || email.split("@")[0], language, { trial: true });
    await sql`insert into alert_channels (org_id, type, name, config)
              values (${orgId}, 'email', ${email}, ${sql.json({ email })})`;
  }
  await createSession(user.id);
  redirect(next ?? "/dashboard");
}

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getT();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (tooManyAttempts(`login:${email}`)) return { error: t("auth.tooMany") };
  const [user] = await sql<{ id: number; passwordHash: string; totpEnabledAt: Date | null }[]>`
    select id, password_hash, totp_enabled_at from users where email = ${email}`;
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: t("auth.invalid") };
  }
  const next = safeNext(formData.get("next"));
  if (user.totpEnabledAt) {
    await startLoginChallenge(user.id);
    redirect(`/login/2fa${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  }
  await createSession(user.id);
  redirect(next ?? "/dashboard");
}

const clientIp = async () => (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

async function sendVerificationEmail(userId: number, email: string, language: Locale) {
  const token = await createUserToken(userId, email, "verify");
  const t = translator(language);
  await enqueueEmail(email, t("verify.email.subject"), t("verify.email.body", { link: `${appUrl()}/verify-email/${token}` }));
}

export async function resendVerification(_: FormState, _formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (user.emailVerifiedAt) redirect("/dashboard");
  if (tooManyAttempts(`verify:${user.id}`, 3, 15 * 60_000)) return { error: t("auth.tooMany") };
  await sendVerificationEmail(user.id, user.email, user.language);
  return { ok: t("verify.resent", { email: user.email }) };
}

/** Always answers the same, so the form can't be used to find out which addresses have an account. */
export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getT();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) return { error: t("err.emailInvalid") };
  if (tooManyAttempts(`reset-ip:${await clientIp()}`, 10, 60 * 60_000)) return { error: t("auth.tooMany") };
  const done = { ok: t("reset.sent") };
  if (tooManyAttempts(`reset:${email}`, 3, 60 * 60_000)) return done;
  const [user] = await sql<{ id: number; language: Locale }[]>`select id, language from users where email = ${email}`;
  if (user) {
    const token = await createUserToken(user.id, email, "reset");
    const mt = translator(user.language);
    await enqueueEmail(email, mt("reset.email.subject"), mt("reset.email.body", { link: `${appUrl()}/reset-password/${token}` }));
  }
  return done;
}

export async function resetPassword(_: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getT();
  const password = String(formData.get("password") ?? "");
  if (password.length < 10 || password.length > 200) return { error: t("err.passwordLength") };
  if (password !== String(formData.get("confirm") ?? "")) return { error: t("reset.mismatch") };
  if (tooManyAttempts(`reset-submit:${await clientIp()}`, 20, 60 * 60_000)) return { error: t("auth.tooMany") };
  const row = await consumeUserToken(String(formData.get("token") ?? ""), "reset");
  if (!row) return { error: t("reset.invalid") };
  const [user] = await sql<{ language: Locale; totpEnabledAt: Date | null }[]>`
    update users set password_hash = ${await hashPassword(password)},
      email_verified_at = coalesce(email_verified_at, now()) -- the link proves access to the inbox
    where id = ${row.userId} returning language, totp_enabled_at`;
  await sql`delete from sessions where user_id = ${row.userId}`;
  const mt = translator(user.language);
  await enqueueEmail(row.email, mt("reset.changedEmail.subject"), mt("reset.changedEmail.body", { link: `${appUrl()}/forgot-password` }));
  // with 2FA, the email link alone must not be enough to get in
  if (user.totpEnabledAt) redirect("/login?reset=1");
  await createSession(row.userId);
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** Language switch for visitors who are not signed in. */
export async function setVisitorLanguage(formData: FormData) {
  const lang = formData.get("lang");
  if (isLocale(lang)) (await cookies()).set("lang", lang, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  redirect(safeNext(formData.get("next")) ?? "/login");
}
