"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { destroySession, hashPassword, requireUser, tooManyAttempts, verifyPassword } from "@/lib/auth";
import { cancelSubscriptionNow } from "@/lib/billing";
import { sql } from "@/lib/db";
import { isLocale, translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { appUrl } from "@/lib/notify";
import { enqueueEmail } from "@/lib/outbox";
import { createUserToken } from "@/lib/tokens";
import type { FormState } from "./types";

export async function setLanguage(formData: FormData) {
  const user = await requireUser();
  const lang = formData.get("lang");
  if (isLocale(lang)) {
    await sql`update users set language = ${lang} where id = ${user.id}`;
    (await cookies()).set("lang", lang, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  }
  revalidatePath("/", "layout");
}

export async function changePassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("password") ?? "");
  const [row] = await sql<{ passwordHash: string }[]>`select password_hash from users where id = ${user.id}`;
  if (!(await verifyPassword(current, row.passwordHash))) return { error: t("account.wrongPassword") };
  if (next.length < 10 || next.length > 200) return { error: t("err.passwordLength") };
  await sql`update users set password_hash = ${await hashPassword(next)} where id = ${user.id}`;
  // sign out every other device
  await sql`delete from sessions where user_id = ${user.id} and id not in (
              select id from sessions where user_id = ${user.id} order by expires_at desc limit 1)`;
  return { ok: t("account.passwordChanged") };
}

/**
 * GDPR Art. 17: deletes the user. Organizations where they are the only member are deleted with them.
 * Refuses if they are the last owner of an organization that still has other members.
 */
export async function deleteAccount(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (String(formData.get("confirm") ?? "").trim().toLowerCase() !== user.email) {
    return { error: t("account.deleteConfirmMismatch") };
  }
  const blocking = await sql<{ name: string }[]>`
    select o.name from orgs o join memberships m on m.org_id = o.id and m.user_id = ${user.id} and m.role = 'owner'
    where not exists (select 1 from memberships m2 where m2.org_id = o.id and m2.user_id <> ${user.id} and m2.role = 'owner')
      and exists (select 1 from memberships m3 where m3.org_id = o.id and m3.user_id <> ${user.id})`;
  if (blocking.length) return { error: t("account.deleteBlocked", { orgs: blocking.map((b) => b.name).join(", ") }) };
  const soleOrgs = await sql<{ orgId: number }[]>`
    select org_id from memberships m where m.user_id = ${user.id}
    and not exists (select 1 from memberships m2 where m2.org_id = m.org_id and m2.user_id <> ${user.id})`;
  try {
    for (const o of soleOrgs) await cancelSubscriptionNow(o.orgId);
  } catch (err) {
    console.error("[billing] cancel before account deletion failed:", err);
    return { error: t("billing.cancelFailed") };
  }
  await sql.begin(async (tx) => {
    await tx`delete from orgs where id in (
               select org_id from memberships m where m.user_id = ${user.id}
               and not exists (select 1 from memberships m2 where m2.org_id = m.org_id and m2.user_id <> ${user.id}))`;
    await tx`delete from users where id = ${user.id}`;
  });
  await destroySession();
  redirect("/login?deleted=1");
}

/** Sends a confirmation link to the new address; the email only changes once it is clicked. */
export async function requestEmailChange(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (tooManyAttempts(`email-change:${user.id}`, 5, 60 * 60_000)) return { error: t("auth.tooMany") };
  const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(formData.get("email"));
  if (!parsed.success) return { error: t("err.emailInvalid") };
  const email = parsed.data;
  if (email === user.email) return { error: t("account.sameEmail") };
  const [row] = await sql<{ passwordHash: string }[]>`select password_hash from users where id = ${user.id}`;
  if (!(await verifyPassword(String(formData.get("password") ?? ""), row.passwordHash))) return { error: t("account.wrongPassword") };
  const [taken] = await sql`select 1 from users where email = ${email}`;
  if (taken) return { error: t("auth.emailTaken") };
  const token = await createUserToken(user.id, email, "email_change");
  const mt = translator(user.language);
  await enqueueEmail(email, mt("account.emailChange.subject"), mt("account.emailChange.body", { old: user.email, link: `${appUrl()}/confirm-email/${token}` }));
  await enqueueEmail(user.email, mt("account.emailChange.noticeSubject"), mt("account.emailChange.noticeBody", { email }));
  return { ok: t("account.emailChangeSent", { email }) };
}
