import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStatusSpec, statusMatches } from "../lib/checks/status";
import { isBlockedAddress } from "../lib/netguard";
import { dailyBars, downtimeWithin, uptimePercent } from "../lib/uptime";
import { parseHeaders } from "../lib/validation";

test("status spec parsing", () => {
  assert.deepEqual(parseStatusSpec("200-299, 301"), [
    [200, 299],
    [301, 301],
  ]);
  assert.equal(parseStatusSpec("abc"), null);
  assert.equal(parseStatusSpec("299-200"), null);
  assert.equal(parseStatusSpec(""), null);
  assert.ok(statusMatches(204, "200-299"));
  assert.ok(!statusMatches(500, "200-399"));
  assert.ok(statusMatches(301, "200,301"));
});

test("private addresses are blocked", () => {
  for (const a of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "0.0.0.0"]) {
    assert.ok(isBlockedAddress(a), `${a} should be blocked`);
  }
  for (const a of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
    assert.ok(!isBlockedAddress(a), `${a} should be allowed`);
  }
});

test("uptime math", () => {
  const now = Date.UTC(2026, 0, 10, 12);
  const hour = 3_600_000;
  const created = new Date(now - 30 * 24 * hour);
  const incidents = [
    { startedAt: new Date(now - 2 * hour), resolvedAt: new Date(now - hour) }, // 1h down
    { startedAt: new Date(now - 48 * hour), resolvedAt: new Date(now - 47.5 * hour) }, // 30m, outside 24h
  ];
  assert.equal(downtimeWithin(incidents, now - 24 * hour, now), 3600);
  const day = uptimePercent(incidents, created, 1, now)!;
  assert.ok(Math.abs(day - (100 - 100 / 24)) < 1e-9);
  // monitor created 2h ago and down for 1h of it → 50%
  assert.equal(uptimePercent(incidents, new Date(now - 2 * hour), 1, now), 50);
  assert.equal(uptimePercent([], new Date(now + hour), 1, now), null);
});

test("daily bars mark days before creation as no data", () => {
  const bars = dailyBars([], new Date(Date.now() - 2 * 86_400_000), 7);
  assert.equal(bars.length, 7);
  assert.equal(bars[0].uptime, null);
  assert.equal(bars[6].uptime, 100);
});

test("header parsing", () => {
  assert.deepEqual(parseHeaders("Authorization: Bearer x:y\n\nX-A: 1"), { authorization: "Bearer x:y", "x-a": "1" });
  assert.throws(() => parseHeaders("no colon here"));
});
