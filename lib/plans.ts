import { sql } from "./db";
import { closeOpenIncident } from "./incidents";
import { limits as envLimits } from "./limits";

export const PLANS = ["free", "solo", "team", "business"] as const;
export type PlanId = (typeof PLANS)[number];
/** "selfhosted": billing is not configured, every org gets the limits from the environment. */
export type EffectivePlan = PlanId | "selfhosted";
export const PAID_PLANS = ["solo", "team", "business"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export type PlanLimits = {
  monitors: number;
  minIntervalSec: number;
  statusPages: number;
  members: number;
  customDomain: boolean;
  whiteLabel: boolean;
  subscribers: boolean;
  /** on-call, escalation policies, API, reports, postmortem action items, org security settings */
  enterprise: boolean;
};

const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: { monitors: 10, minIntervalSec: 300, statusPages: 1, members: 1, customDomain: false, whiteLabel: false, subscribers: false, enterprise: false },
  solo: { monitors: 50, minIntervalSec: 60, statusPages: 3, members: 1, customDomain: false, whiteLabel: false, subscribers: false, enterprise: false },
  team: { monitors: 100, minIntervalSec: 60, statusPages: 20, members: 5, customDomain: true, whiteLabel: true, subscribers: true, enterprise: false },
  business: { monitors: 250, minIntervalSec: 30, statusPages: 50, members: 25, customDomain: true, whiteLabel: true, subscribers: true, enterprise: true },
};

export const TRIAL_DAYS = num("TRIAL_DAYS", 14);

export const billingEnabled = () => !!process.env.STRIPE_SECRET_KEY;

export function planLimits(plan: EffectivePlan): PlanLimits {
  if (plan === "selfhosted") {
    return {
      monitors: envLimits.monitorsPerOrg,
      minIntervalSec: envLimits.minIntervalSec,
      statusPages: envLimits.statusPagesPerOrg,
      members: envLimits.membersPerOrg,
      customDomain: true,
      whiteLabel: true,
      subscribers: true,
      enterprise: true,
    };
  }
  return { ...PLAN_LIMITS[plan], minIntervalSec: Math.max(PLAN_LIMITS[plan].minIntervalSec, envLimits.minIntervalSec) };
}

/** What the org gets, given what is stored in the database. */
export function effectivePlan(org: { effectivePlan: PlanId }): EffectivePlan {
  return billingEnabled() ? org.effectivePlan : "selfhosted";
}

// past_due: Stripe is still retrying the payment, keep access until it gives up
const PAYING = new Set(["active", "trialing", "past_due"]);

export type BillingState = {
  plan: PlanId;
  subscriptionStatus: string | null;
  trialEndsAt: Date | null;
};

export function computePlan(o: BillingState, now = new Date()): PlanId {
  if (o.subscriptionStatus && PAYING.has(o.subscriptionStatus) && o.plan !== "free") return o.plan;
  if (o.trialEndsAt && o.trialEndsAt > now) return "business"; // trials get the top plan
  return "free";
}

export function trialDaysLeft(o: BillingState, now = new Date()): number | null {
  if (o.subscriptionStatus && PAYING.has(o.subscriptionStatus)) return null;
  if (!o.trialEndsAt || o.trialEndsAt <= now) return null;
  return Math.ceil((o.trialEndsAt.getTime() - now.getTime()) / 86_400_000);
}

/** Recomputes the org's effective plan and applies its limits. */
export async function refreshPlan(orgId: number) {
  const [o] = await sql<(BillingState & { effectivePlan: PlanId })[]>`
    select plan, subscription_status, trial_ends_at, effective_plan from orgs where id = ${orgId}`;
  if (!o) return;
  const next = computePlan(o);
  if (next !== o.effectivePlan) await sql`update orgs set effective_plan = ${next} where id = ${orgId}`;
  await enforceLimits(orgId, next);
}

/** Runs periodically in the worker: trials expire without any event. */
export async function refreshAllPlans() {
  if (!billingEnabled()) return;
  const orgs = await sql<{ id: number }[]>`select id from orgs`;
  for (const o of orgs) await refreshPlan(o.id);
}

/**
 * Applies the plan to existing monitors: raises intervals below the minimum and pauses monitors over the limit
 * (newest first). Monitors paused this way are resumed when the plan allows them again.
 */
export async function enforceLimits(orgId: number, plan: PlanId) {
  if (!billingEnabled()) return;
  const l = planLimits(plan);
  await sql`update monitors set interval_sec = ${l.minIntervalSec}
            where org_id = ${orgId} and interval_sec < ${l.minIntervalSec} and type <> 'heartbeat'`;
  const [{ active }] = await sql<{ active: number }[]>`
    select count(*)::int as active from monitors where org_id = ${orgId} and active`;
  if (active > l.monitors) {
    const paused = await sql<{ id: number }[]>`
      update monitors set active = false, status = 'paused', paused_by_plan = true
      where id in (select id from monitors where org_id = ${orgId} and active
                   order by created_at desc, id desc limit ${active - l.monitors})
      returning id`;
    for (const m of paused) await closeOpenIncident(m.id);
  } else if (active < l.monitors) {
    await sql`
      update monitors set active = true, status = 'pending', paused_by_plan = false, consecutive_failures = 0,
        activated_at = now(), next_check_at = now()
      where id in (select id from monitors where org_id = ${orgId} and paused_by_plan
                   order by created_at, id limit ${l.monitors - active})`;
  }
}

/** Stored plan ids whose orgs have a feature; with billing disabled every org has every feature. For SQL filters. */
export function plansWith(feature: "customDomain" | "whiteLabel" | "subscribers" | "enterprise"): PlanId[] {
  return PLANS.filter((p) => !billingEnabled() || PLAN_LIMITS[p][feature]);
}
export const subscriberPlans = () => plansWith("subscribers");

/** Thrown when the org's plan lacks a feature; `guarded` turns it into a form error. */
export class PlanError extends Error {
  constructor() {
    super("This feature is not included in your plan.");
  }
}
