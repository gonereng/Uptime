import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sql } from "./db";
import type { Locale } from "./i18n";
import { effectivePlan, planLimits, TRIAL_DAYS, billingEnabled, type EffectivePlan, type PlanId, type PlanLimits } from "./plans";

const COOKIE = "session";
const SESSION_DAYS = 30;

export const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
const secureCookies = () => (process.env.APP_URL ?? "").startsWith("https://");

export type SessionUser = {
  id: number;
  email: string;
  language: Locale;
  currentOrgId: number | null;
  emailVerifiedAt: Date | null;
  totpEnabledAt: Date | null;
};

export const ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

export type Org = { id: number; name: string; language: Locale; effectivePlan: PlanId };
export type Ctx = { user: SessionUser; org: Org; role: Role; plan: EffectivePlan; limits: PlanLimits };

export const verificationRequired = () => process.env.REQUIRE_EMAIL_VERIFICATION !== "false";

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export async function createSession(userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await sql`insert into sessions (id, user_id, expires_at) values (${sha256(token)}, ${userId}, ${expires})`;
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: secureCookies(), sameSite: "lax", path: "/", expires });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await sql`delete from sessions where id = ${sha256(token)}`;
  store.delete(COOKIE);
}

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [user] = await sql<SessionUser[]>`
    select u.id, u.email, u.language, u.current_org_id, u.email_verified_at, u.totp_enabled_at from sessions s join users u on u.id = s.user_id
    where s.id = ${sha256(token)} and s.expires_at > now()`;
  return user ?? null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** Creates an organization owned by the user and makes it their current one. Only a user's first org gets a trial. */
export async function createOrg(userId: number, name: string, language: Locale, opts: { trial?: boolean } = {}): Promise<number> {
  const trial = opts.trial && billingEnabled();
  return sql.begin(async (tx) => {
    const [org] = await tx<{ id: number }[]>`
      insert into orgs (name, language, trial_ends_at, effective_plan)
      values (${name}, ${language}, ${trial ? new Date(Date.now() + TRIAL_DAYS * 86_400_000) : null}, ${trial ? "business" : "free"})
      returning id`;
    await tx`insert into memberships (org_id, user_id, role) values (${org.id}, ${userId}, 'owner')`;
    await tx`update users set current_org_id = ${org.id} where id = ${userId}`;
    return org.id;
  });
}

/** The signed-in user, their current organization and their role in it. */
export const getCtx = cache(async (): Promise<Ctx> => {
  const user = await requireUser();
  if (!user.emailVerifiedAt && verificationRequired()) redirect("/verify-email");
  const load = (orgId: number | null) => sql<(Org & { role: Role; require2fa: boolean })[]>`
    select o.id, o.name, o.language, o.effective_plan, o.require_2fa, m.role from memberships m join orgs o on o.id = m.org_id
    where m.user_id = ${user.id} ${orgId ? sql`and o.id = ${orgId}` : sql``}
    order by o.id limit 1`;
  let [row] = await load(user.currentOrgId);
  if (!row) {
    // current org missing (removed from it, or never set): fall back to any membership, else a new org
    [row] = await load(null);
    if (!row) {
      await createOrg(user.id, user.email.split("@")[0], user.language);
      [row] = await load(null);
    }
    await sql`update users set current_org_id = ${row.id} where id = ${user.id}`;
  }
  const { role, require2fa, ...org } = row;
  const plan = effectivePlan(org);
  const limits = planLimits(plan);
  // the organization requires two-factor authentication of all members
  if (require2fa && limits.enterprise && !user.totpEnabledAt) redirect("/setup-2fa");
  return { user, org, role, plan, limits };
});

export function can(ctx: Pick<Ctx, "role">, min: Role): boolean {
  return RANK[ctx.role] >= RANK[min];
}

export class ForbiddenError extends Error {
  constructor() {
    super("You do not have permission to do this.");
  }
}

/** Context of the current org, requiring at least the given role. */
export async function requireRole(min: Role): Promise<Ctx> {
  const ctx = await getCtx();
  if (!can(ctx, min)) throw new ForbiddenError();
  return ctx;
}

/** Only allow same-site relative redirect targets. */
export function safeNext(next: unknown): string | null {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

// Simple in-memory rate limiting (single instance deployment).
const attempts = new Map<string, { count: number; resetAt: number }>();
export function tooManyAttempts(key: string, max = 10, windowMs = 15 * 60_000): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    if (attempts.size > 10_000) for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
    return false;
  }
  entry.count++;
  return entry.count > max;
}

/** For pages: like requireRole, but sends users without permission back to the dashboard. */
export async function requirePageRole(min: Role): Promise<Ctx> {
  const ctx = await getCtx();
  if (!can(ctx, min)) redirect("/dashboard");
  return ctx;
}
