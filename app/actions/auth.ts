"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createOrg, createSession, destroySession, hashPassword, safeNext, tooManyAttempts, verifyPassword } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isLocale, localeFromHeader } from "@/lib/i18n";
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
    insert into users (email, password_hash, language) values (${email}, ${await hashPassword(password)}, ${language})
    returning id`;
  const next = safeNext(formData.get("next"));
  if (!next?.startsWith("/invite/")) {
    // invited users join an existing organization instead of getting their own
    const orgId = await createOrg(user.id, orgName || email.split("@")[0], language);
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
  const [user] = await sql<{ id: number; passwordHash: string }[]>`
    select id, password_hash from users where email = ${email}`;
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: t("auth.invalid") };
  }
  await createSession(user.id);
  redirect(safeNext(formData.get("next")) ?? "/dashboard");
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
