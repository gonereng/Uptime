import { cookies } from "next/headers";
import { randomToken, sha256 } from "./auth";
import { sql } from "./db";
import { hashRecoveryCode, openSecret, verifyTotp } from "./totp";

const CHALLENGE_COOKIE = "mfa";
const CHALLENGE_MIN = 5;
const MAX_ATTEMPTS = 5;

/** Checks a TOTP code or an unused recovery code. Each code works only once. */
export async function verifySecondFactor(userId: number, code: string): Promise<"totp" | "recovery" | null> {
  const [u] = await sql<{ totpSecret: string | null; totpLastStep: string | null }[]>`
    select totp_secret, totp_last_step from users where id = ${userId}`;
  if (!u?.totpSecret) return null;
  const step = verifyTotp(openSecret(u.totpSecret), code, u.totpLastStep === null ? null : Number(u.totpLastStep));
  if (step !== null) {
    // atomic, so two requests with the same code can't both succeed
    const rows = await sql`update users set totp_last_step = ${step}
                           where id = ${userId} and (totp_last_step is null or totp_last_step < ${step}) returning id`;
    return rows.length ? "totp" : null;
  }
  if (code.replace(/\s/g, "").length >= 12) {
    const rows = await sql`update recovery_codes set used_at = now()
                           where user_id = ${userId} and code_hash = ${hashRecoveryCode(code)} and used_at is null returning id`;
    if (rows.length) return "recovery";
  }
  return null;
}

export async function replaceRecoveryCodes(userId: number, codes: string[]) {
  await sql.begin(async (tx) => {
    await tx`delete from recovery_codes where user_id = ${userId}`;
    for (const c of codes) await tx`insert into recovery_codes (user_id, code_hash) values (${userId}, ${hashRecoveryCode(c)})`;
  });
}

/** After a correct password: remember the user for a few minutes until the second factor is entered. */
export async function startLoginChallenge(userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + CHALLENGE_MIN * 60_000);
  await sql`delete from login_challenges where user_id = ${userId} or expires_at < now()`;
  await sql`insert into login_challenges (id, user_id, expires_at) values (${sha256(token)}, ${userId}, ${expires})`;
  (await cookies()).set(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function getLoginChallenge(): Promise<{ id: string; userId: number; email: string } | null> {
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!token) return null;
  const [row] = await sql<{ id: string; userId: number; email: string }[]>`
    select c.id, c.user_id, u.email from login_challenges c join users u on u.id = c.user_id
    where c.id = ${sha256(token)} and c.expires_at > now() and c.attempts < ${MAX_ATTEMPTS}`;
  return row ?? null;
}

/** Counts a failed attempt; returns false once the challenge is used up. */
export async function failLoginChallenge(id: string): Promise<boolean> {
  const [row] = await sql<{ attempts: number }[]>`
    update login_challenges set attempts = attempts + 1 where id = ${id} returning attempts`;
  return !!row && row.attempts < MAX_ATTEMPTS;
}

export async function endLoginChallenge(id: string) {
  await sql`delete from login_challenges where id = ${id}`;
  (await cookies()).delete(CHALLENGE_COOKIE);
}
