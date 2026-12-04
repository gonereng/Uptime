import assert from "node:assert/strict";
import { test } from "node:test";
import { fromLocalInput, toLocalInput } from "../lib/format";
import { dictionaries, localeFromHeader, translator } from "../lib/i18n";
import { formatAlert } from "../lib/notify";
import { parseChannel } from "../lib/validation";

test("dictionaries have the same keys and placeholders", () => {
  const en = dictionaries.en;
  const de = dictionaries.de;
  assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort());
  const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
  for (const k of Object.keys(en) as (keyof typeof en)[]) {
    assert.equal(vars(de[k]), vars(en[k]), `placeholders differ for ${k}`);
  }
});

test("translator interpolates and picks locale", () => {
  assert.equal(translator("de")("common.days", { n: 3 }), "3 Tage");
  assert.equal(translator("en")("common.days", { n: 3 }), "3 days");
  assert.equal(localeFromHeader("en-US,en;q=0.9"), "en");
  assert.equal(localeFromHeader("de-DE,de;q=0.9,en;q=0.8"), "de");
  assert.equal(localeFromHeader(null), "de");
  assert.equal(localeFromHeader("fr-FR"), "en");
});

test("alerts are localized", () => {
  const e = { kind: "down" as const, monitorId: 1, monitorName: "Shop", target: "https://shop.de", reason: "Timeout", at: new Date() };
  assert.match(formatAlert(e, "de").subject, /AUSFALL/);
  assert.match(formatAlert(e, "en").subject, /DOWN/);
  assert.match(formatAlert(e, "de").text, /Timeout/);
});

test("datetime-local round trip in Europe/Berlin incl. DST", () => {
  // winter (UTC+1) and summer (UTC+2)
  assert.equal(fromLocalInput("2026-01-15T02:00")!.toISOString(), "2026-01-15T01:00:00.000Z");
  assert.equal(fromLocalInput("2026-07-15T02:00")!.toISOString(), "2026-07-15T00:00:00.000Z");
  assert.equal(toLocalInput(new Date("2026-07-15T00:00:00Z")), "2026-07-15T02:00");
  assert.equal(fromLocalInput("garbage"), null);
});

test("channel validation", () => {
  assert.deepEqual(parseChannel({ type: "ntfy", name: "Phone", topic: "my-alerts" }), {
    ok: true,
    type: "ntfy",
    name: "Phone",
    config: { server: "https://ntfy.sh", topic: "my-alerts" },
  });
  assert.equal(parseChannel({ type: "slack", name: "x", webhookUrl: "http://insecure" }).ok, false);
  assert.equal(parseChannel({ type: "matrix", name: "x", homeserver: "https://matrix.org", roomId: "nope", accessToken: "t" }).ok, false);
  assert.equal(parseChannel({ type: "pagerduty", name: "x", routingKey: "abc", region: "mars" }).ok, false);
  assert.equal(parseChannel({ type: "unknown", name: "x" }).ok, false);
  const pd = parseChannel({ type: "pagerduty", name: "On call", routingKey: "abc" });
  assert.ok(pd.ok && pd.config.region === "eu");
});
