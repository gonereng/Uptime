import type { CheckResult } from "../lib/checks";
import { sql } from "../lib/db";
import { markDown, markUp } from "../lib/incidents";
import { notifyMonitor } from "../lib/notify";
export { syncMaintenance } from "../lib/maintenance";
export { processOutbox } from "../lib/outbox";
import { monitorTarget, type Monitor } from "../lib/types";
import { config } from "./config";
import { health } from "./health";

const SSL_THRESHOLDS = [30, 14, 7, 1];

/** Applies a check result: stores it, handles retries/confirmation and up/down transitions. */
export async function processResult(m: Monitor, r: CheckResult) {
  health.record(m.id, r.ok);
  await sql`
    insert into check_results (monitor_id, checked_at, ok, response_ms, status_code, error)
    values (${m.id}, now(), ${r.ok}, ${r.responseMs}, ${r.statusCode ?? null}, ${r.error ?? null})`;

  if (m.type === "ssl" && r.sslExpiresAt) await handleSslExpiry(m, r.sslExpiresAt);

  if (r.ok) {
    await sql`
      update monitors set consecutive_failures = 0, last_error = null, last_response_ms = ${r.responseMs}
      where id = ${m.id}`;
    if (m.status !== "up") await markUp(m);
    return;
  }

  const failures = m.consecutiveFailures + 1;
  const confirmed = failures >= config.confirmChecks;
  const alreadyDown = m.status === "down";
  let goDown = confirmed && !alreadyDown;
  if (goDown && health.isDegraded()) {
    console.log(`[worker] monitor ${m.id} failed ${failures}x but network is degraded; holding back the alert`);
    goDown = false;
  }
  // While a failure is unconfirmed, re-check sooner than the normal interval.
  const retrySoon = !alreadyDown && !goDown;
  const retrySec = Math.min(config.retryIntervalSec, m.intervalSec);
  await sql`
    update monitors set
      consecutive_failures = ${failures},
      last_error = ${r.error ?? null},
      last_response_ms = ${r.responseMs},
      next_check_at = case when ${retrySoon} then now() + make_interval(secs => ${retrySec}) else next_check_at end
    where id = ${m.id}`;
  if (goDown) await markDown(m, r.error ?? "Check failed");
}

async function handleSslExpiry(m: Monitor, expiresAt: Date) {
  const daysLeft = Math.floor((expiresAt.getTime() - Date.now()) / 86_400_000);
  await sql`update monitors set ssl_expires_at = ${expiresAt} where id = ${m.id}`;
  if (daysLeft > SSL_THRESHOLDS[0]) {
    if (m.sslLastAlertDays !== null) await sql`update monitors set ssl_last_alert_days = null where id = ${m.id}`;
    return;
  }
  if (daysLeft < 0) return; // expired: the check itself fails and a DOWN alert is sent
  const threshold = Math.min(...SSL_THRESHOLDS.filter((t) => daysLeft <= t));
  if (m.sslLastAlertDays !== null && m.sslLastAlertDays <= threshold) return;
  await sql`update monitors set ssl_last_alert_days = ${threshold} where id = ${m.id}`;
  await notifyMonitor({
    kind: "ssl_expiring",
    monitorId: m.id,
    monitorName: m.name,
    target: monitorTarget(m),
    daysLeft,
    at: new Date(),
  });
}

/** Marks heartbeat monitors DOWN when no ping arrived within interval + grace. */
export async function evaluateHeartbeats() {
  const overdue = await sql<Monitor[]>`
    select * from monitors
    where type = 'heartbeat' and active and status not in ('down', 'maintenance')
      and greatest(coalesce(last_heartbeat_at, activated_at), activated_at)
          + make_interval(secs => interval_sec + heartbeat_grace_sec) < now()`;
  for (const m of overdue) {
    const last = m.lastHeartbeatAt && m.lastHeartbeatAt > m.activatedAt ? m.lastHeartbeatAt : null;
    await sql`
      insert into check_results (monitor_id, ok, error)
      values (${m.id}, false, 'Heartbeat missed')`;
    await markDown(m, last ? `No heartbeat since ${last.toISOString()}` : "No heartbeat received yet");
  }
}

/** Aggregates raw results into daily_stats for today and yesterday. */
export async function rollupDailyStats() {
  await sql`
    insert into daily_stats (monitor_id, day, checks, ok_checks, avg_ms, p95_ms)
    select monitor_id, checked_at::date, count(*), count(*) filter (where ok),
           round(avg(response_ms))::int,
           round(percentile_cont(0.95) within group (order by response_ms))::int
    from check_results
    where checked_at >= current_date - 1
    group by monitor_id, checked_at::date
    on conflict (monitor_id, day) do update set
      checks = excluded.checks, ok_checks = excluded.ok_checks,
      avg_ms = excluded.avg_ms, p95_ms = excluded.p95_ms`;
}

export async function cleanup() {
  // delete in batches to keep locks short
  for (;;) {
    const rows = await sql`
      delete from check_results where ctid in (
        select ctid from check_results
        where checked_at < now() - make_interval(days => ${config.rawRetentionDays})
        limit 10000)
      returning 1`;
    if (rows.length < 10000) break;
  }
  await sql`delete from daily_stats where day < current_date - ${config.dailyRetentionDays}::int`;
  await sql`delete from sessions where expires_at < now()`;
  await sql`delete from user_tokens where expires_at < now()`;
  await sql`delete from login_challenges where expires_at < now()`;
  // audit log retention per organization (0 = keep forever)
  await sql`delete from audit_log a using orgs o where o.id = a.org_id and o.audit_retention_days > 0
            and a.created_at < now() - make_interval(days => o.audit_retention_days)`;
  if (process.env.REQUIRE_EMAIL_VERIFICATION !== "false") {
    // accounts whose email was never confirmed, with organizations nobody else is in
    await sql.begin(async (tx) => {
      const stale = await tx<{ id: number }[]>`
        select id from users where email_verified_at is null and created_at < now() - interval '7 days'`;
      if (stale.length === 0) return;
      const ids = stale.map((u) => u.id);
      await tx`delete from orgs o where exists (select 1 from memberships m where m.org_id = o.id and m.user_id in ${tx(ids)})
               and not exists (select 1 from memberships m where m.org_id = o.id and m.user_id not in ${tx(ids)})
               and o.stripe_subscription_id is null`;
      await tx`delete from users where id in ${tx(ids)}`;
    });
  }
}
