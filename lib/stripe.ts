import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaidPlan } from "./plans";

/** Minimal Stripe REST client (no SDK needed for the few calls we make). */
const apiBase = () => process.env.STRIPE_API_BASE ?? "https://api.stripe.com";

export class StripeError extends Error {}

/** Encodes nested objects the way Stripe expects: a[b][0][c]=v */
export function formEncode(params: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") out.push(...formEncode(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export async function stripe<T = Record<string, unknown>>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  const body = formEncode(params).join("&");
  const url = `${apiBase()}${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": "2024-06-20",
    },
    body: method === "GET" ? undefined : body,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new StripeError(json.error?.message ?? `Stripe ${method} ${path} failed with ${res.status}`);
  return json;
}

// --- prices ---------------------------------------------------------------

export type Interval = "month" | "year";
const PRICE_ENV: Record<PaidPlan, Record<Interval, string>> = {
  solo: { month: "STRIPE_PRICE_SOLO_MONTHLY", year: "STRIPE_PRICE_SOLO_YEARLY" },
  team: { month: "STRIPE_PRICE_TEAM_MONTHLY", year: "STRIPE_PRICE_TEAM_YEARLY" },
  business: { month: "STRIPE_PRICE_BUSINESS_MONTHLY", year: "STRIPE_PRICE_BUSINESS_YEARLY" },
};

export function priceIdFor(plan: PaidPlan, interval: Interval): string | null {
  return process.env[PRICE_ENV[plan][interval]] || null;
}

export function planForPrice(priceId: string): { plan: PaidPlan; interval: Interval } | null {
  for (const plan of Object.keys(PRICE_ENV) as PaidPlan[]) {
    for (const interval of ["month", "year"] as Interval[]) {
      if (priceIdFor(plan, interval) === priceId) return { plan, interval };
    }
  }
  return null;
}

export type PriceInfo = { amount: number; currency: string; taxBehavior: string | null };
const priceCache = new Map<string, { at: number; info: PriceInfo | null }>();

/** Price shown on the billing page, read from Stripe and cached for an hour. */
export async function priceInfo(priceId: string | null): Promise<PriceInfo | null> {
  if (!priceId) return null;
  const hit = priceCache.get(priceId);
  if (hit && Date.now() - hit.at < 3600_000) return hit.info;
  let info: PriceInfo | null = null;
  try {
    const p = await stripe<{ unit_amount: number; currency: string; tax_behavior: string | null }>("GET", `/v1/prices/${encodeURIComponent(priceId)}`);
    info = { amount: p.unit_amount / 100, currency: p.currency.toUpperCase(), taxBehavior: p.tax_behavior };
  } catch (err) {
    console.error("[stripe] price lookup failed:", err);
  }
  priceCache.set(priceId, { at: Date.now(), info });
  return info;
}

// --- webhooks -------------------------------------------------------------

/** Verifies the Stripe-Signature header (HMAC-SHA256 of "timestamp.payload"). */
export function verifySignature(payload: string, header: string | null, secret: string, toleranceSec = 300, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.split("=", 2) as [string, string]);
  const ts = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!ts || sigs.length === 0 || !/^\d+$/.test(ts)) return false;
  if (Math.abs(now / 1000 - Number(ts)) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${ts}.${payload}`).digest();
  return sigs.some((s) => {
    const got = Buffer.from(s, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export function signPayload(payload: string, secret: string, ts = Math.floor(Date.now() / 1000)): string {
  return `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex")}`;
}

export type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end?: number;
  metadata?: Record<string, string>;
  items: { data: { price: { id: string }; current_period_end?: number }[] };
};
