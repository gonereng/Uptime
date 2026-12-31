import Link from "next/link";
import { openPortal, startCheckout } from "@/app/actions/billing";
import { ActionForm } from "@/components/ActionForm";
import { Table } from "@/components/Table";
import { can, requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDay } from "@/lib/format";
import type { Locale, TFn } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { billingEnabled, PAID_PLANS, PLAN_LIMITS, PLANS, trialDaysLeft, type PaidPlan, type PlanId } from "@/lib/plans";
import { priceIdFor, priceInfo, type PriceInfo } from "@/lib/stripe";

export const dynamic = "force-dynamic";

type BillingRow = {
  plan: PlanId;
  effectivePlan: PlanId;
  trialEndsAt: Date | null;
  subscriptionStatus: string | null;
  billingInterval: "month" | "year" | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  stripeCustomerId: string | null;
};

function money(p: PriceInfo | null, locale: Locale, t: TFn, interval: "month" | "year") {
  if (!p) return "–";
  const amount = new Intl.NumberFormat(locale === "de" ? "de-DE" : "en-IE", { style: "currency", currency: p.currency }).format(p.amount);
  const tax = p.taxBehavior === "exclusive" ? ` ${t("billing.plusVat")}` : p.taxBehavior === "inclusive" ? ` ${t("billing.inclVat")}` : "";
  return `${amount} / ${t(interval === "month" ? "billing.month" : "billing.year")}${tax}`;
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const ctx = await requirePageRole("admin");
  const { t, locale } = await getT();
  const { checkout } = await searchParams;

  if (!billingEnabled()) {
    return (
      <>
        <h1>{t("billing.title")}</h1>
        <div className="card">{t("billing.disabled")}</div>
      </>
    );
  }

  const [b] = await sql<BillingRow[]>`
    select plan, effective_plan, trial_ends_at, subscription_status, billing_interval, current_period_end,
      cancel_at_period_end, stripe_customer_id
    from orgs where id = ${ctx.org.id}`;
  const [usage] = await sql<{ monitors: number; pages: number; members: number; pausedByPlan: number }[]>`
    select (select count(*)::int from monitors where org_id = ${ctx.org.id}) as monitors,
           (select count(*)::int from status_pages where org_id = ${ctx.org.id}) as pages,
           (select count(*)::int from memberships where org_id = ${ctx.org.id}) as members,
           (select count(*)::int from monitors where org_id = ${ctx.org.id} and paused_by_plan) as paused_by_plan`;
  const trialLeft = trialDaysLeft(b);
  const subscribed = !!b.subscriptionStatus && !["canceled", "incomplete_expired"].includes(b.subscriptionStatus);
  const owner = can(ctx, "owner");

  const prices = Object.fromEntries(
    await Promise.all(
      PAID_PLANS.map(async (p) => [p, { month: await priceInfo(priceIdFor(p, "month")), year: await priceInfo(priceIdFor(p, "year")) }] as const),
    ),
  ) as Record<PaidPlan, { month: PriceInfo | null; year: PriceInfo | null }>;
  const planName = (p: PlanId) => t(`billing.plan.${p}`);
  const yes = "✓";
  const no = "–";

  return (
    <>
      <h1>{t("billing.title")}</h1>
      {checkout === "success" && <div className="card ok-text" style={{ marginBottom: 16 }}>{t("billing.checkoutSuccess")}</div>}
      {checkout === "cancelled" && <div className="card muted" style={{ marginBottom: 16 }}>{t("billing.checkoutCancelled")}</div>}

      <div className="card">
        <p>
          {t("billing.currentPlan")}: <strong>{planName(b.effectivePlan)}</strong>
          {trialLeft !== null && <> · {t("billing.trialLeft", { n: trialLeft })}</>}
        </p>
        {subscribed && (
          <p className="muted small">
            {t("billing.status", { status: t(`billing.subStatus.${b.subscriptionStatus as "active"}`) })}
            {b.billingInterval && <> · {t(b.billingInterval === "month" ? "billing.monthly" : "billing.yearly")}</>}
            {b.currentPeriodEnd && (
              <>
                {" "}
                · {t(b.cancelAtPeriodEnd ? "billing.endsOn" : "billing.renewsOn", { date: formatDay(b.currentPeriodEnd, locale) })}
              </>
            )}
          </p>
        )}
        {b.subscriptionStatus === "past_due" && <p className="error-text">{t("billing.pastDue")}</p>}
        {!subscribed && trialLeft === null && <p className="muted small">{t("billing.freeHint")}</p>}
        {usage.pausedByPlan > 0 && <p className="error-text">{t("billing.pausedCount", { n: usage.pausedByPlan })}</p>}
        {owner && b.stripeCustomerId && (
          <ActionForm action={openPortal} submitLabel={t("billing.portal")} submitClass="secondary" className="">
            <p className="muted small">{t("billing.portalHint")}</p>
          </ActionForm>
        )}
      </div>

      <h2>{t("billing.usage")}</h2>
      <div className="grid-4">
        <div className="stat">
          <div className="label">{t("nav.monitors")}</div>
          <div className="value">
            {usage.monitors} / {ctx.limits.monitors}
          </div>
        </div>
        <div className="stat">
          <div className="label">{t("nav.statusPages")}</div>
          <div className="value">
            {usage.pages} / {ctx.limits.statusPages}
          </div>
        </div>
        <div className="stat">
          <div className="label">{t("nav.team")}</div>
          <div className="value">
            {usage.members} / {ctx.limits.members}
          </div>
        </div>
        <div className="stat">
          <div className="label">{t("billing.interval")}</div>
          <div className="value">{ctx.limits.minIntervalSec} s</div>
        </div>
      </div>

      <h2>{t("billing.plans")}</h2>
      <div className="card" style={{ padding: 0 }}>
        <Table layout="scroll">
          <thead>
            <tr>
              <th />
              {PLANS.map((p) => (
                <th key={p}>
                  {planName(p)} {b.effectivePlan === p && <span className="tag">{t("billing.yourPlan")}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("billing.monthly")}</td>
              <td>{t("billing.free")}</td>
              {PAID_PLANS.map((p) => <td key={p}>{money(prices[p].month, locale, t, "month")}</td>)}
            </tr>
            <tr>
              <td>{t("billing.yearly")}</td>
              <td>{t("billing.free")}</td>
              {PAID_PLANS.map((p) => <td key={p}>{money(prices[p].year, locale, t, "year")}</td>)}
            </tr>
            <tr>
              <td>{t("nav.monitors")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].monitors}</td>)}
            </tr>
            <tr>
              <td>{t("billing.interval")}</td>
              {PLANS.map((p) => (
                <td key={p}>{PLAN_LIMITS[p].minIntervalSec >= 60 ? `${PLAN_LIMITS[p].minIntervalSec / 60} min` : `${PLAN_LIMITS[p].minIntervalSec} s`}</td>
              ))}
            </tr>
            <tr>
              <td>{t("nav.statusPages")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].statusPages}</td>)}
            </tr>
            <tr>
              <td>{t("billing.members")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].members}</td>)}
            </tr>
            <tr>
              <td>{t("sp.customDomain")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].customDomain ? yes : no}</td>)}
            </tr>
            <tr>
              <td>{t("billing.whiteLabel")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].whiteLabel ? yes : no}</td>)}
            </tr>
            <tr>
              <td>{t("sp.subscribers")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].subscribers ? yes : no}</td>)}
            </tr>
            <tr>
              <td>{t("billing.enterpriseFeatures")}</td>
              {PLANS.map((p) => <td key={p}>{PLAN_LIMITS[p].enterprise ? yes : no}</td>)}
            </tr>
          </tbody>
        </Table>
      </div>

      {owner && !subscribed && (
        <>
          <h2>{t("billing.upgrade")}</h2>
          <ActionForm action={startCheckout} submitLabel={t("billing.toCheckout")}>
            <div className="form-grid">
              <div className="field">
                <label>{t("billing.plan")}</label>
                <label className="checkbox">
                  <input type="radio" name="plan" value="solo" /> {planName("solo")}
                </label>
                <label className="checkbox">
                  <input type="radio" name="plan" value="team" defaultChecked /> {planName("team")}
                </label>
                <label className="checkbox">
                  <input type="radio" name="plan" value="business" /> {planName("business")}
                </label>
              </div>
              <div className="field">
                <label>{t("billing.billing")}</label>
                <label className="checkbox">
                  <input type="radio" name="interval" value="month" defaultChecked /> {t("billing.monthly")}
                </label>
                <label className="checkbox">
                  <input type="radio" name="interval" value="year" /> {t("billing.yearly")}
                </label>
              </div>
            </div>
            <div className="field">
              <label className="checkbox">
                <input type="checkbox" name="acceptTerms" required />
                <span>
                  {t("billing.termsPrefix")} <Link href={process.env.TERMS_URL || "/agb"}>{t("legal.terms")}</Link>.
                </span>
              </label>
            </div>
          </ActionForm>
        </>
      )}
      {owner && subscribed && <p className="muted small">{t("billing.changeInPortal")}</p>}
      {!owner && <p className="muted small">{t("billing.ownerOnly")}</p>}
    </>
  );
}
