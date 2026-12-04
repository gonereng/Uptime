"use server";

import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { appUrl } from "@/lib/notify";
import { billingEnabled, PAID_PLANS, type PaidPlan } from "@/lib/plans";
import { priceIdFor, stripe, type Interval } from "@/lib/stripe";
import { guarded } from "./guard";
import type { FormState } from "./types";

async function ensureCustomer(org: { id: number; name: string }, email: string, locale: string): Promise<string> {
  const [row] = await sql<{ stripeCustomerId: string | null }[]>`select stripe_customer_id from orgs where id = ${org.id}`;
  if (row.stripeCustomerId) return row.stripeCustomerId;
  const customer = await stripe<{ id: string }>("POST", "/v1/customers", {
    email,
    name: org.name,
    preferred_locales: [locale],
    metadata: { org_id: org.id },
  });
  const [saved] = await sql<{ stripeCustomerId: string }[]>`
    update orgs set stripe_customer_id = coalesce(stripe_customer_id, ${customer.id}) where id = ${org.id}
    returning stripe_customer_id`;
  return saved.stripeCustomerId;
}

/** Starts Stripe Checkout for a plan. Orgs that already pay change their plan in the customer portal. */
export async function startCheckout(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("owner");
    const { t, locale } = await getT();
    if (!billingEnabled()) return { error: t("billing.disabled") };
    const plan = String(formData.get("plan")) as PaidPlan;
    const interval = (formData.get("interval") === "year" ? "year" : "month") as Interval;
    if (!PAID_PLANS.includes(plan)) return { error: t("err.fieldRequired") };
    const price = priceIdFor(plan, interval);
    if (!price) return { error: t("billing.priceMissing") };
    if (formData.get("acceptTerms") !== "on") return { error: t("billing.acceptTerms") };

    const [org] = await sql<{ subscriptionStatus: string | null }[]>`select subscription_status from orgs where id = ${ctx.org.id}`;
    if (org.subscriptionStatus && !["canceled", "incomplete_expired"].includes(org.subscriptionStatus)) {
      return openPortalFor(ctx.org.id, locale);
    }

    let url: string;
    try {
      const customer = await ensureCustomer(ctx.org, ctx.user.email, locale);
      const session = await stripe<{ url: string }>("POST", "/v1/checkout/sessions", {
        mode: "subscription",
        customer,
        client_reference_id: ctx.org.id,
        line_items: [{ price, quantity: 1 }],
        success_url: `${appUrl()}/dashboard/billing?checkout=success`,
        cancel_url: `${appUrl()}/dashboard/billing?checkout=cancelled`,
        subscription_data: { metadata: { org_id: ctx.org.id } },
        locale,
        allow_promotion_codes: true,
        billing_address_collection: "required",
        tax_id_collection: { enabled: true },
        customer_update: { name: "auto", address: "auto" },
        automatic_tax: process.env.STRIPE_AUTOMATIC_TAX === "true" ? { enabled: true } : undefined,
      });
      url = session.url;
    } catch (err) {
      console.error("[billing] checkout failed:", err);
      return { error: t("billing.stripeError") };
    }
    await audit(ctx, "billing.checkout_started", { plan, interval });
    redirect(url);
  });
}

async function openPortalFor(orgId: number, locale: string): Promise<FormState> {
  const { t } = await getT();
  const [org] = await sql<{ stripeCustomerId: string | null }[]>`select stripe_customer_id from orgs where id = ${orgId}`;
  if (!org.stripeCustomerId) return { error: t("billing.noCustomer") };
  let url: string;
  try {
    const session = await stripe<{ url: string }>("POST", "/v1/billing_portal/sessions", {
      customer: org.stripeCustomerId,
      return_url: `${appUrl()}/dashboard/billing`,
      locale,
    });
    url = session.url;
  } catch (err) {
    console.error("[billing] portal failed:", err);
    return { error: t("billing.stripeError") };
  }
  redirect(url);
}

/** Customer portal: change plan, payment method, billing address; download invoices; cancel. */
export async function openPortal(_: FormState, _formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("owner");
    const { locale } = await getT();
    return openPortalFor(ctx.org.id, locale);
  });
}
