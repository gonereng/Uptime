import { sql } from "./db";
import { translator, type Locale } from "./i18n";
import { appUrl } from "./notify";
import { enqueueEmails } from "./outbox";
import { refreshPlan } from "./plans";
import { planForPrice, stripe, type StripeSubscription } from "./stripe";

/** Stores a subscription's current state on its org. Always re-reads it from Stripe, so event order doesn't matter. */
export async function syncSubscription(subscriptionId: string, orgIdHint?: number) {
  const sub = await stripe<StripeSubscription>("GET", `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`);
  const metaOrg = Number(sub.metadata?.org_id) || orgIdHint;
  const [org] = await sql<{ id: number; stripeSubscriptionId: string | null }[]>`
    select id, stripe_subscription_id from orgs
    where stripe_customer_id = ${sub.customer} ${metaOrg ? sql`or id = ${metaOrg}` : sql``}
    order by (stripe_customer_id = ${sub.customer}) desc limit 1`;
  if (!org) {
    console.warn(`[billing] no organization for subscription ${sub.id}`);
    return;
  }
  // an older, replaced subscription must not overwrite the current one
  const ended = ["canceled", "incomplete_expired"].includes(sub.status);
  if (ended && org.stripeSubscriptionId && org.stripeSubscriptionId !== sub.id) return;

  const item = sub.items.data[0];
  const mapped = item ? planForPrice(item.price.id) : null;
  if (!mapped && !ended) console.warn(`[billing] unknown price ${item?.price.id} on subscription ${sub.id}`);
  const periodEnd = sub.current_period_end ?? item?.current_period_end;
  await sql`
    update orgs set
      stripe_customer_id = ${sub.customer},
      stripe_subscription_id = ${sub.id},
      subscription_status = ${sub.status},
      plan = ${mapped?.plan ?? "free"},
      billing_interval = ${mapped?.interval ?? null},
      current_period_end = ${periodEnd ? new Date(periodEnd * 1000) : null},
      cancel_at_period_end = ${sub.cancel_at_period_end}
    where id = ${org.id}`;
  await refreshPlan(org.id);
  await sql`insert into audit_log (org_id, user_id, action, details)
            values (${org.id}, null, 'billing.subscription_updated',
                    ${sql.json({ status: sub.status, plan: mapped?.plan ?? null, interval: mapped?.interval ?? null })})`;
}

/** Tells the owners that a payment failed. */
export async function notifyPaymentFailed(customerId: string) {
  const [org] = await sql<{ id: number; name: string; language: Locale }[]>`
    select id, name, language from orgs where stripe_customer_id = ${customerId}`;
  if (!org) return;
  const owners = await sql<{ email: string }[]>`
    select u.email from memberships m join users u on u.id = m.user_id where m.org_id = ${org.id} and m.role = 'owner'`;
  const t = translator(org.language);
  await enqueueEmails(
    owners.map((o) => ({
      to: o.email,
      subject: t("billing.failedEmail.subject", { org: org.name }),
      body: t("billing.failedEmail.body", { org: org.name, link: `${appUrl()}/dashboard/billing` }),
    })),
  );
}

/** Cancels the org's subscription immediately (used before the org is deleted). */
export async function cancelSubscriptionNow(orgId: number) {
  const [org] = await sql<{ stripeSubscriptionId: string | null; subscriptionStatus: string | null }[]>`
    select stripe_subscription_id, subscription_status from orgs where id = ${orgId}`;
  if (!org?.stripeSubscriptionId || ["canceled", "incomplete_expired"].includes(org.subscriptionStatus ?? "")) return;
  await stripe("DELETE", `/v1/subscriptions/${encodeURIComponent(org.stripeSubscriptionId)}`);
}
