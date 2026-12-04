import { notifyPaymentFailed, syncSubscription } from "@/lib/billing";
import { sql } from "@/lib/db";
import { billingEnabled } from "@/lib/plans";
import { verifySignature } from "@/lib/stripe";

type Event = { id: string; type: string; data: { object: Record<string, unknown> } };

export async function POST(req: Request) {
  if (!billingEnabled()) return new Response("billing disabled", { status: 404 });
  const payload = await req.text();
  if (!verifySignature(payload, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET ?? "")) {
    return new Response("invalid signature", { status: 400 });
  }
  const event = JSON.parse(payload) as Event;
  const [seen] = await sql`select 1 from stripe_events where id = ${event.id}`;
  if (seen) return Response.json({ received: true, duplicate: true });

  const obj = event.data.object;
  try {
    switch (event.type) {
      case "checkout.session.completed":
        if (obj.mode === "subscription" && typeof obj.subscription === "string") {
          await syncSubscription(obj.subscription, Number(obj.client_reference_id) || undefined);
        }
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await syncSubscription(String(obj.id));
        break;
      case "invoice.payment_failed":
        if (typeof obj.customer === "string") await notifyPaymentFailed(obj.customer);
        break;
    }
  } catch (err) {
    // Stripe retries on non-2xx responses
    console.error(`[stripe] handling ${event.type} ${event.id} failed:`, err);
    return new Response("error", { status: 500 });
  }
  await sql`insert into stripe_events (id, type) values (${event.id}, ${event.type}) on conflict do nothing`;
  return Response.json({ received: true });
}
