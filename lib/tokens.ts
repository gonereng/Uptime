import { randomToken, sha256 } from "./auth";
import { sql } from "./db";

export type TokenKind = "verify" | "reset" | "email_change";
const LIFETIME_MIN: Record<TokenKind, number> = { verify: 48 * 60, reset: 60, email_change: 24 * 60 };

// "email_change" tokens carry the new address; the others must match the current one

/** Creates a single-use token for an email link. Older tokens of the same kind are invalidated. */
export async function createUserToken(userId: number, email: string, kind: TokenKind): Promise<string> {
  const token = randomToken();
  await sql.begin(async (tx) => {
    await tx`delete from user_tokens where user_id = ${userId} and kind = ${kind}`;
    await tx`insert into user_tokens (token_hash, user_id, kind, email, expires_at)
             values (${sha256(token)}, ${userId}, ${kind}, ${email},
                     now() + make_interval(mins => ${LIFETIME_MIN[kind]}))`;
  });
  return token;
}

/** Looks a token up without using it (to show the reset form). */
export async function peekUserToken(token: string, kind: TokenKind) {
  const [row] = await sql<{ userId: number; email: string }[]>`
    select t.user_id, t.email from user_tokens t join users u on u.id = t.user_id
    where t.token_hash = ${sha256(token)} and t.kind = ${kind} and t.expires_at > now()
      and (t.kind = 'email_change' or u.email = t.email)`;
  return row ?? null;
}

/** Uses up a token. Returns its user, or null if invalid, expired or issued for an old email address. */
export async function consumeUserToken(token: string, kind: TokenKind) {
  const [row] = await sql<{ userId: number; email: string; valid: boolean }[]>`
    delete from user_tokens t using users u
    where t.token_hash = ${sha256(token)} and t.kind = ${kind} and u.id = t.user_id
    returning t.user_id, t.email, t.expires_at > now() and (t.kind = 'email_change' or u.email = t.email) as valid`;
  return row?.valid ? { userId: row.userId, email: row.email } : null;
}

/** Used by the link in the verification email (see app/verify-email/[token]/route.ts). */
export async function verifyEmailToken(token: string): Promise<boolean> {
  const row = await consumeUserToken(token, "verify");
  if (!row) return false;
  await sql`update users set email_verified_at = coalesce(email_verified_at, now()) where id = ${row.userId}`;
  return true;
}
