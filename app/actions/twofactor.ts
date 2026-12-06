"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, requireUser, safeNext, tooManyAttempts, verifyPassword } from "@/lib/auth";
import { sql } from "@/lib/db";
import { translator, type Locale } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { appUrl } from "@/lib/notify";
import { enqueueEmail } from "@/lib/outbox";
import { generateRecoveryCodes, generateSecret, openSecret, sealSecret, verifyTotp } from "@/lib/totp";
import {
  endLoginChallenge,
  failLoginChallenge,
  getLoginChallenge,
  replaceRecoveryCodes,
  verifySecondFactor,
} from "@/lib/twofactor";
import type { FormState } from "./types";

async function notify(email: string, language: Locale, kind: "enabled" | "disabled") {
  const t = translator(language);
  await enqueueEmail(email, t(`twofa.email.${kind}Subject`), t(`twofa.email.${kind}Body`, { link: `${appUrl()}/dashboard/settings/2fa` }));
}

/** Step 1: create a secret; it only becomes active after a correct code. */
export async function startTotpSetup() {
  const user = await requireUser();
  await sql`update users set totp_pending_secret = ${sealSecret(generateSecret())} where id = ${user.id} and totp_enabled_at is null`;
  revalidatePath("/dashboard/settings/2fa");
  revalidatePath("/setup-2fa");
}

export async function cancelTotpSetup() {
  const user = await requireUser();
  await sql`update users set totp_pending_secret = null where id = ${user.id}`;
  revalidatePath("/dashboard/settings/2fa");
}

/** Step 2: confirm with a code from the app. Returns the recovery codes, shown once. */
export async function confirmTotpSetup(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (tooManyAttempts(`2fa-setup:${user.id}`, 10, 15 * 60_000)) return { error: t("auth.tooMany") };
  const [u] = await sql<{ totpPendingSecret: string | null; totpEnabledAt: Date | null }[]>`
    select totp_pending_secret, totp_enabled_at from users where id = ${user.id}`;
  if (u.totpEnabledAt) return { error: t("twofa.alreadyOn") };
  if (!u.totpPendingSecret) return { error: t("twofa.startAgain") };
  const step = verifyTotp(openSecret(u.totpPendingSecret), String(formData.get("code") ?? ""), null);
  if (step === null) return { error: t("twofa.wrongCode") };
  const codes = generateRecoveryCodes();
  await sql`update users set totp_secret = totp_pending_secret, totp_pending_secret = null, totp_enabled_at = now(),
              totp_last_step = ${step} where id = ${user.id}`;
  await replaceRecoveryCodes(user.id, codes);
  // other devices must log in again with the second factor
  await sql`delete from sessions where user_id = ${user.id} and id not in (
              select id from sessions where user_id = ${user.id} order by expires_at desc limit 1)`;
  await notify(user.email, user.language, "enabled");
  return { ok: t("twofa.enabled"), codes };
}

export async function disableTotp(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (tooManyAttempts(`2fa-disable:${user.id}`, 10, 15 * 60_000)) return { error: t("auth.tooMany") };
  const [u] = await sql<{ passwordHash: string }[]>`select password_hash from users where id = ${user.id}`;
  if (!(await verifyPassword(String(formData.get("password") ?? ""), u.passwordHash))) return { error: t("account.wrongPassword") };
  if (!(await verifySecondFactor(user.id, String(formData.get("code") ?? "")))) return { error: t("twofa.wrongCode") };
  const [required] = await sql<{ name: string }[]>`
    select o.name from memberships m join orgs o on o.id = m.org_id where m.user_id = ${user.id} and o.require_2fa limit 1`;
  if (required) return { error: t("security.cannotDisable", { org: required.name }) };
  await sql`update users set totp_secret = null, totp_pending_secret = null, totp_enabled_at = null, totp_last_step = null
            where id = ${user.id}`;
  await sql`delete from recovery_codes where user_id = ${user.id}`;
  await notify(user.email, user.language, "disabled");
  revalidatePath("/dashboard/settings/2fa");
  return { ok: t("twofa.disabled") };
}

export async function regenerateRecoveryCodes(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  if (tooManyAttempts(`2fa-codes:${user.id}`, 10, 15 * 60_000)) return { error: t("auth.tooMany") };
  if ((await verifySecondFactor(user.id, String(formData.get("code") ?? ""))) !== "totp") return { error: t("twofa.wrongCode") };
  const codes = generateRecoveryCodes();
  await replaceRecoveryCodes(user.id, codes);
  return { ok: t("twofa.newCodes"), codes };
}

/** Second login step: code from the app or a recovery code. */
export async function verifyLogin2fa(_: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getT();
  const challenge = await getLoginChallenge();
  if (!challenge) redirect("/login?expired=1");
  const kind = await verifySecondFactor(challenge.userId, String(formData.get("code") ?? ""));
  if (!kind) {
    const left = await failLoginChallenge(challenge.id);
    if (!left) {
      await endLoginChallenge(challenge.id);
      redirect("/login?expired=1");
    }
    return { error: t("twofa.wrongCode") };
  }
  await endLoginChallenge(challenge.id);
  await createSession(challenge.userId);
  if (kind === "recovery") {
    const [{ left }] = await sql<{ left: number }[]>`
      select count(*)::int as left from recovery_codes where user_id = ${challenge.userId} and used_at is null`;
    if (left <= 3) redirect(`/dashboard/settings/2fa?codesLeft=${left}`);
  }
  redirect(safeNext(formData.get("next")) ?? "/dashboard");
}
