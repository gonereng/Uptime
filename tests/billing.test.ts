import assert from "node:assert/strict";
import { test } from "node:test";
import { computePlan, planLimits, trialDaysLeft } from "../lib/plans";
import { formEncode, planForPrice, priceIdFor, signPayload, verifySignature } from "../lib/stripe";

test("effective plan follows subscription, then trial, then free", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const future = new Date("2026-06-05T12:00:00Z");
  const past = new Date("2026-05-01T00:00:00Z");
  assert.equal(computePlan({ plan: "solo", subscriptionStatus: "active", trialEndsAt: future }, now), "solo");
  assert.equal(computePlan({ plan: "team", subscriptionStatus: "past_due", trialEndsAt: null }, now), "team");
  assert.equal(computePlan({ plan: "team", subscriptionStatus: "canceled", trialEndsAt: null }, now), "free");
  assert.equal(computePlan({ plan: "team", subscriptionStatus: "unpaid", trialEndsAt: future }, now), "business"); // trial still running
  assert.equal(computePlan({ plan: "free", subscriptionStatus: null, trialEndsAt: future }, now), "business");
  assert.equal(computePlan({ plan: "free", subscriptionStatus: null, trialEndsAt: past }, now), "free");
  assert.equal(trialDaysLeft({ plan: "free", subscriptionStatus: null, trialEndsAt: future }, now), 4);
  assert.equal(trialDaysLeft({ plan: "solo", subscriptionStatus: "active", trialEndsAt: future }, now), null);
});

test("plan limits", () => {
  assert.equal(planLimits("free").customDomain, false);
  assert.equal(planLimits("team").subscribers, true);
  assert.ok(planLimits("free").minIntervalSec >= 300);
  assert.equal(planLimits("selfhosted").whiteLabel, true);
});

test("stripe webhook signatures", () => {
  const payload = JSON.stringify({ id: "evt_1" });
  const header = signPayload(payload, "whsec_test");
  assert.ok(verifySignature(payload, header, "whsec_test"));
  assert.ok(!verifySignature(payload + " ", header, "whsec_test"));
  assert.ok(!verifySignature(payload, header, "whsec_other"));
  assert.ok(!verifySignature(payload, null, "whsec_test"));
  const old = signPayload(payload, "whsec_test", Math.floor(Date.now() / 1000) - 3600);
  assert.ok(!verifySignature(payload, old, "whsec_test"));
});

test("stripe form encoding and price mapping", () => {
  assert.deepEqual(formEncode({ a: 1, b: { c: "x y" }, l: [{ price: "p_1", quantity: 1 }], skip: undefined }), [
    "a=1",
    "b%5Bc%5D=x%20y",
    "l%5B0%5D%5Bprice%5D=p_1",
    "l%5B0%5D%5Bquantity%5D=1",
  ]);
  process.env.STRIPE_PRICE_TEAM_YEARLY = "price_team_y";
  assert.equal(priceIdFor("team", "year"), "price_team_y");
  assert.deepEqual(planForPrice("price_team_y"), { plan: "team", interval: "year" });
  assert.equal(planForPrice("price_unknown"), null);
});
