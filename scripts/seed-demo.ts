/**
 * Fills the database with a realistic demo organization: monitors with 30 days of history,
 * incidents, on-call schedules, maintenance windows and a status page.
 *
 *   npm run seed:demo                    creates demo@example.com (password printed at the end)
 *   DEMO_PASSWORD=… npm run seed:demo    with a password of your choice
 *
 * Run it on a demo or local database only. It replaces an existing demo account. The monitors point
 * at example domains, so a running worker will check them and mark most of them down.
 */
import { randomBytes } from "node:crypto";
import { hashPassword } from "../lib/auth";
import { sql } from "../lib/db";

const DEMO_EMAIL = process.env.DEMO_EMAIL ?? "demo@example.com";
const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString("base64url");
const MIN = 60_000;
const DAY = 86_400_000;
const now = Date.now();

// deterministic pseudo-random numbers, so every run looks the same
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);

type Spec = {
  name: string; type: "http" | "keyword" | "ping" | "port" | "ssl" | "heartbeat"; url?: string; hostname?: string; port?: number;
  base: number; jitter: number; interval: number; status?: "up" | "down" | "paused" | "maintenance";
};
const MONITORS: Spec[] = [
  { name: "Shop – Startseite", type: "http", url: "https://shop.example.com", base: 182, jitter: 40, interval: 60 },
  { name: "Checkout", type: "keyword", url: "https://shop.example.com/checkout", base: 246, jitter: 55, interval: 60 },
  { name: "Public API", type: "http", url: "https://api.example.com/v2/health", base: 94, jitter: 22, interval: 30 },
  { name: "Payments webhook", type: "http", url: "https://api.example.com/webhooks/stripe", base: 128, jitter: 30, interval: 60, status: "down" },
  { name: "Kundenportal", type: "http", url: "https://portal.example.com/login", base: 312, jitter: 70, interval: 60 },
  { name: "Marketing site", type: "http", url: "https://www.example.com", base: 141, jitter: 35, interval: 300 },
  { name: "Docs", type: "keyword", url: "https://docs.example.com", base: 118, jitter: 25, interval: 300 },
  { name: "Mail server (SMTP)", type: "port", hostname: "mail.example.com", port: 587, base: 38, jitter: 9, interval: 120 },
  { name: "DB primary", type: "ping", hostname: "db1.internal.example.com", base: 4, jitter: 2, interval: 60, status: "maintenance" },
  { name: "Nightly backup", type: "heartbeat", base: 0, jitter: 0, interval: 86400 },
  { name: "TLS certificate shop", type: "ssl", hostname: "shop.example.com", port: 443, base: 52, jitter: 10, interval: 3600 },
  { name: "Staging", type: "http", url: "https://staging.example.com", base: 420, jitter: 90, interval: 300, status: "paused" },
];

/** Response time with a daily rhythm (slower at peak hours) and noise. */
function responseAt(s: Spec, t: number) {
  const hour = new Date(t).getUTCHours() + 1;
  const peak = 1 + 0.35 * Math.max(0, Math.sin(((hour - 6) / 24) * 2 * Math.PI));
  const spike = rand() < 0.01 ? 2.5 : 1;
  return Math.max(1, Math.round((s.base * peak + (rand() - 0.5) * 2 * s.jitter) * spike));
}

async function main() {
  await sql`delete from orgs where id in (select m.org_id from memberships m join users u on u.id = m.user_id where u.email = ${DEMO_EMAIL})`;
  await sql`delete from users where email = any(${[DEMO_EMAIL, "lena@example.com", "jonas@example.com", "mira@example.com"]})`;

  const hash = await hashPassword(password);
  const created = new Date(now - 45 * DAY);
  const users = await sql<{ id: number; email: string }[]>`
    insert into users ${sql(
      [DEMO_EMAIL, "lena@example.com", "jonas@example.com", "mira@example.com"].map((email) => ({
        email, passwordHash: hash, language: "de", emailVerifiedAt: created, createdAt: created,
      })),
    )} returning id, email`;
  const [org] = await sql<{ id: number }[]>`
    insert into orgs (name, language, plan, effective_plan) values ('Acme Shop GmbH', 'de', 'business', 'business') returning id`;
  await sql`insert into memberships ${sql(users.map((u, i) => ({ orgId: org.id, userId: u.id, role: i === 0 ? "owner" : i === 3 ? "viewer" : "editor" })))}`;
  await sql`update users set current_org_id = ${org.id} where id in ${sql(users.map((u) => u.id))}`;

  const ids: number[] = [];
  for (const [i, s] of MONITORS.entries()) {
    const status = s.status ?? "up";
    const last = status === "paused" ? null : new Date(now - 20_000);
    const [m] = await sql<{ id: number }[]>`
      insert into monitors (org_id, name, type, url, hostname, port, interval_sec, status, active, created_at, activated_at,
        last_checked_at, last_response_ms, heartbeat_token, last_heartbeat_at, ssl_expires_at, keyword, next_check_at)
      values (${org.id}, ${s.name}, ${s.type}, ${s.url ?? null}, ${s.hostname ?? null}, ${s.port ?? null}, ${s.interval}, ${status},
        ${status !== "paused"}, ${new Date(now - (40 - i) * DAY)}, ${new Date(now - (40 - i) * DAY)}, ${last},
        ${status === "down" ? null : s.base || null}, ${s.type === "heartbeat" ? randomBytes(12).toString("hex") : null},
        ${s.type === "heartbeat" ? new Date(now - 7 * 3600_000) : null}, ${s.type === "ssl" ? new Date(now + 64 * DAY) : null},
        ${s.type === "keyword" ? "Warenkorb" : null}, ${new Date(now + 60_000)})
      returning id`;
    ids.push(m.id);
  }

  // raw results: the last 48 hours every 5 minutes; daily stats for 30 days
  const rows: { monitorId: number; checkedAt: Date; ok: boolean; responseMs: number | null; statusCode: number | null }[] = [];
  for (const [i, s] of MONITORS.entries()) {
    if (s.type === "heartbeat" || s.status === "paused") continue;
    for (let t = now - 2 * DAY; t < now; t += 5 * MIN) {
      const downNow = s.status === "down" && t > now - 38 * MIN;
      rows.push({ monitorId: ids[i], checkedAt: new Date(t), ok: !downNow, responseMs: downNow ? null : responseAt(s, t), statusCode: downNow ? 502 : s.type.startsWith("http") || s.type === "keyword" ? 200 : null });
    }
  }
  for (let i = 0; i < rows.length; i += 2000) {
    await sql`insert into check_results ${sql(rows.slice(i, i + 2000), "monitorId", "checkedAt", "ok", "responseMs", "statusCode")}`;
  }
  const daily = [];
  for (const [i, s] of MONITORS.entries()) {
    if (s.type === "heartbeat") continue;
    for (let d = 30; d >= 1; d--) {
      const day = new Date(now - d * DAY).toISOString().slice(0, 10);
      const checks = Math.round(86400 / s.interval);
      const avg = responseAt(s, now - d * DAY + 12 * 3600_000);
      daily.push({ monitorId: ids[i], day, checks, okChecks: checks - (rand() < 0.08 ? Math.ceil(rand() * 4) : 0), avgMs: avg, p95Ms: Math.round(avg * 1.6) });
    }
  }
  await sql`insert into daily_stats ${sql(daily)}`;

  // incidents: resolved ones over the last month, one open on the payments webhook
  const inc = (monitor: number, startAgo: number, minutes: number | null, cause: string, severity: string, rootCause: string | null = null) => ({
    monitorId: ids[monitor], startedAt: new Date(now - startAgo), resolvedAt: minutes === null ? null : new Date(now - startAgo + minutes * MIN),
    cause, severity, rootCause,
  });
  const incidents = [
    inc(3, 38 * MIN, null, "HTTP 502 Bad Gateway", "critical"),
    inc(1, 2 * DAY + 5 * 3600_000, 14, "Keyword \"Warenkorb\" not found", "critical", "Deployment rolled out a broken template; rolled back."),
    inc(2, 4 * DAY + 2 * 3600_000, 3, "Timeout after 10 s", "major"),
    inc(4, 9 * DAY, 27, "HTTP 503 Service Unavailable", "major", "Session store ran out of memory during the newsletter campaign."),
    inc(0, 16 * DAY, 6, "Connection reset", "minor"),
    inc(7, 23 * DAY, 41, "Connection refused on port 587", "major", "Mail server restarted after a kernel update."),
  ];
  const incRows = await sql<{ id: number; resolvedAt: Date | null; startedAt: Date }[]>`
    insert into incidents ${sql(incidents, "monitorId", "startedAt", "resolvedAt", "cause", "severity", "rootCause")} returning id, started_at, resolved_at`;
  for (const r of incRows) {
    await sql`insert into incident_events (incident_id, kind, details, created_at) values (${r.id}, 'opened', '{}', ${r.startedAt})`;
    if (r.resolvedAt) await sql`insert into incident_events (incident_id, kind, details, created_at) values (${r.id}, 'resolved', '{}', ${r.resolvedAt})`;
  }

  // on-call
  const sched = async (name: string, rotation: string, members: number[]) => {
    const [s] = await sql<{ id: number }[]>`
      insert into oncall_schedules (org_id, name, rotation, starts_on) values (${org.id}, ${name}, ${rotation}, ${new Date(now - 21 * DAY).toISOString().slice(0, 10)}) returning id`;
    await sql`insert into oncall_participants ${sql(members.map((u, position) => ({ scheduleId: s.id, userId: users[u].id, position })))}`;
  };
  await sched("Platform (24/7)", "weekly", [1, 2, 0]);
  await sched("Shop business hours", "daily", [2, 0]);

  // maintenance: weekly database window (active now for the DB monitor) and a one-off migration
  const [w1] = await sql<{ id: number }[]>`
    insert into maintenance_windows (org_id, title, description, starts_at, ends_at, recurrence)
    values (${org.id}, 'Database patching', 'Weekly security updates for the database cluster.', ${new Date(now - 20 * MIN)}, ${new Date(now + 40 * MIN)}, 'weekly') returning id`;
  await sql`insert into maintenance_monitors (window_id, monitor_id) values (${w1.id}, ${ids[8]})`;
  await sql`
    insert into maintenance_windows (org_id, title, starts_at, ends_at)
    values (${org.id}, 'Checkout migration to new payment provider', ${new Date(now + 3 * DAY)}, ${new Date(now + 3 * DAY + 2 * 3600_000)})`;

  // status page with subscribers
  const [page] = await sql<{ id: number }[]>`
    insert into status_pages (org_id, slug, title, description, language, subscribers_enabled)
    values (${org.id}, ${`acme-${randomBytes(3).toString("hex")}`}, 'Acme Shop Status', 'Live status of the Acme online shop and API.', 'de', true) returning id`;
  await sql`insert into status_page_monitors ${sql([0, 1, 2, 3, 4, 6].map((m, position) => ({ statusPageId: page.id, monitorId: ids[m], position })))}`;
  await sql`insert into status_page_subscribers ${sql(
    Array.from({ length: 37 }, (_, i) => ({ statusPageId: page.id, email: `kunde${i}@example.org`, token: randomBytes(16).toString("hex"), confirmedAt: new Date(now - i * DAY) })),
  )}`;

  // alert channels
  await sql`insert into alert_channels ${sql([
    { orgId: org.id, name: "Ops e-mail", type: "email", config: sql.json({ email: "ops@example.com" }) },
    { orgId: org.id, name: "#incidents", type: "slack", config: sql.json({ url: "https://hooks.slack.com/services/T000/B000/XXXX" }) },
  ])}`;

  await sql`
    insert into system_state (key, value, updated_at) values ('worker', '{"inFlight":0}', now())
    on conflict (key) do update set updated_at = now()`;

  console.log(`demo organization ready: ${DEMO_EMAIL}`);
  if (!process.env.DEMO_PASSWORD) console.log(`password: ${password}`);
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
