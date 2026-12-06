import assert from "node:assert/strict";
import { test } from "node:test";
import { mapSeverity, parseEvent } from "../lib/events";
import { onCallAt, shiftIndex, upcomingShifts, type Schedule } from "../lib/oncall";
import { toCsv } from "../lib/reports";

// times below are Europe/Berlin (the default APP_TIMEZONE)
process.env.APP_TIMEZONE ??= "Europe/Berlin";

const weekly: Schedule = {
  id: 1,
  name: "Ops",
  rotation: "weekly",
  handoffTime: "09:00:00",
  handoffWeekday: 1, // Monday
  startsOn: "2026-03-02", // a Monday
  participants: [10, 20, 30],
  overrides: [],
};

test("weekly rotation hands off on Monday 09:00 local time", () => {
  // Mon 2 Mar 09:00 CET = 08:00 UTC
  assert.equal(onCallAt(weekly, new Date("2026-03-02T08:00:00Z")).userId, 10);
  assert.equal(onCallAt(weekly, new Date("2026-03-09T07:59:00Z")).userId, 10); // Mon 08:59 CET
  assert.equal(onCallAt(weekly, new Date("2026-03-09T08:00:00Z")).userId, 20);
  assert.equal(onCallAt(weekly, new Date("2026-03-16T08:00:00Z")).userId, 30);
  assert.equal(onCallAt(weekly, new Date("2026-03-23T08:00:00Z")).userId, 10); // wraps around
});

test("handoff stays at 09:00 across the daylight saving change", () => {
  // DST starts Sun 29 Mar 2026; Mon 30 Mar 09:00 CEST = 07:00 UTC
  assert.equal(onCallAt(weekly, new Date("2026-03-30T06:59:00Z")).userId, 10);
  assert.equal(onCallAt(weekly, new Date("2026-03-30T07:00:00Z")).userId, 20);
  const shifts = upcomingShifts(weekly, 2, new Date("2026-03-25T12:00:00Z"));
  assert.equal(shifts[0].start.toISOString(), "2026-03-23T08:00:00.000Z");
  assert.equal(shifts[0].end.toISOString(), "2026-03-30T07:00:00.000Z");
  assert.equal(shifts[1].userId, 20);
});

test("a rotation starting mid-week counts from the preceding handoff day", () => {
  const s = { ...weekly, startsOn: "2026-03-04" }; // Wednesday
  assert.equal(shiftIndex(s, new Date("2026-03-04T12:00:00Z")), 0);
  assert.equal(shiftIndex(s, new Date("2026-03-09T08:00:00Z")), 1);
});

test("daily rotation and times before the start", () => {
  const s: Schedule = { ...weekly, rotation: "daily", handoffTime: "08:00", startsOn: "2026-06-01" };
  assert.equal(onCallAt(s, new Date("2026-06-01T06:00:00Z")).userId, 10); // 08:00 CEST
  assert.equal(onCallAt(s, new Date("2026-06-02T05:59:00Z")).userId, 10);
  assert.equal(onCallAt(s, new Date("2026-06-02T06:00:00Z")).userId, 20);
  // before the start the rotation runs backwards instead of failing
  assert.equal(onCallAt(s, new Date("2026-05-31T12:00:00Z")).userId, 30);
});

test("overrides win over the rotation, only within their window", () => {
  const s: Schedule = {
    ...weekly,
    overrides: [{ id: 7, userId: 99, startsAt: new Date("2026-03-10T00:00:00Z"), endsAt: new Date("2026-03-11T00:00:00Z") }],
  };
  assert.deepEqual(onCallAt(s, new Date("2026-03-10T12:00:00Z")), { userId: 99, overrideId: 7 });
  assert.deepEqual(onCallAt(s, new Date("2026-03-11T00:00:00Z")), { userId: 20, overrideId: null });
});

test("empty schedule has nobody on call", () => {
  assert.equal(onCallAt({ ...weekly, participants: [] }, new Date()).userId, null);
});

test("generic events", () => {
  assert.deepEqual(parseEvent({ action: "trigger", summary: "Disk full", severity: "critical" }), {
    action: "trigger",
    summary: "Disk full",
    severity: "critical",
  });
  assert.equal(parseEvent({ action: "resolve" })?.action, "resolve");
  assert.equal(parseEvent({ action: "explode" }), null);
  assert.equal(parseEvent({ foo: 1 }), null);
});

test("Alertmanager webhook", () => {
  const firing = {
    version: "4",
    status: "firing",
    commonLabels: { alertname: "HighLatency", severity: "warning" },
    commonAnnotations: { summary: "p99 latency above 2s" },
    alerts: [
      { status: "firing", labels: { alertname: "HighLatency" } },
      { status: "firing", labels: { alertname: "HighLatency" } },
    ],
  };
  assert.deepEqual(parseEvent(firing), { action: "trigger", summary: "p99 latency above 2s (+1)", severity: "major" });
  assert.equal(parseEvent({ ...firing, status: "resolved", alerts: [{ status: "resolved" }] })?.action, "resolve");
});

test("Grafana webhook", () => {
  const ev = parseEvent({ status: "firing", title: "[FIRING:1] CPU", alerts: [{ status: "firing", labels: { severity: "critical" } }] });
  assert.equal(ev?.action, "trigger");
  assert.equal(ev?.severity, "critical");
  assert.equal(ev?.summary, "[FIRING:1] CPU");
});

test("severity mapping", () => {
  assert.equal(mapSeverity("page"), "critical");
  assert.equal(mapSeverity("info"), "minor");
  assert.equal(mapSeverity(undefined), "major");
});

test("CSV quoting and formula neutralizing", () => {
  assert.equal(toCsv([["a", 'b"c', "x,y"]]), 'a,"b""c","x,y"\r\n');
  assert.equal(toCsv([["=HYPERLINK(1)"]]), "\"'=HYPERLINK(1)\"\r\n");
});
