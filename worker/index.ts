import { runCheck } from "../lib/checks";
import { sql } from "../lib/db";
import type { Monitor } from "../lib/types";
import { processEscalations } from "../lib/escalation";
import { refreshAllPlans } from "../lib/plans";
import { config } from "./config";
import { health } from "./health";
import { cleanup, evaluateHeartbeats, processOutbox, processResult, rollupDailyStats, syncMaintenance } from "./process";
import { verifyMail } from "../lib/mail";

let inFlight = 0;
let stopping = false;

async function claimDue(limit: number): Promise<Monitor[]> {
  // Claims due monitors by pushing next_check_at forward; SKIP LOCKED makes it safe to run several workers.
  return sql<Monitor[]>`
    update monitors set next_check_at = now() + make_interval(secs => interval_sec), last_checked_at = now()
    where id in (
      select id from monitors
      where active and type not in ('heartbeat', 'external') and status <> 'maintenance' and next_check_at <= now()
      order by next_check_at
      limit ${limit}
      for update skip locked)
    returning *`;
}

async function runOne(m: Monitor) {
  inFlight++;
  try {
    const result = await runCheck(m);
    await processResult(m, result);
  } catch (err) {
    console.error(`[worker] monitor ${m.id} failed to process:`, err);
  } finally {
    inFlight--;
  }
}

async function tick() {
  const free = config.concurrency - inFlight;
  if (free <= 0 || stopping) return;
  const due = await claimDue(free);
  for (const m of due) void runOne(m);
}

function every(seconds: number, name: string, fn: () => Promise<unknown>, runNow = true) {
  let running = false;
  const run = async () => {
    if (running || stopping) return;
    running = true;
    try {
      await fn();
    } catch (err) {
      console.error(`[worker] ${name} failed:`, err);
    } finally {
      running = false;
    }
  };
  if (runNow) void run();
  return setInterval(run, seconds * 1000);
}

async function writeWorkerState() {
  await sql`
    insert into system_state (key, value, updated_at)
    values ('worker', ${sql.json({ inFlight, pid: process.pid })}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

async function pingWatchdog() {
  if (!config.watchdogUrl) return;
  await fetch(config.watchdogUrl, { signal: AbortSignal.timeout(10_000) });
}

console.log(`[worker] starting (concurrency ${config.concurrency}, confirm after ${config.confirmChecks} failures)`);
await health.runCanaries();
await verifyMail();

const timers = [
  every(1, "tick", tick),
  every(config.canaryIntervalSec, "canaries", () => health.runCanaries(), false),
  every(10, "maintenance", syncMaintenance),
  every(10, "heartbeats", evaluateHeartbeats),
  every(5, "outbox", () => processOutbox()),
  every(10, "worker-state", writeWorkerState),
  every(60, "watchdog", pingWatchdog),
  every(600, "rollup", rollupDailyStats),
  every(3600, "cleanup", cleanup),
  every(600, "plans", refreshAllPlans),
  every(15, "escalations", processEscalations),
];

async function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log("[worker] shutting down, waiting for running checks…");
  timers.forEach(clearInterval);
  const deadline = Date.now() + 30_000;
  while (inFlight > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
