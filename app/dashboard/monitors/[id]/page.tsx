import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteMonitor, togglePause } from "@/app/actions/monitors";
import { ResponseChart } from "@/components/ResponseChart";
import { StatusBadge } from "@/components/StatusBadge";
import { Table } from "@/components/Table";
import { UptimeBars } from "@/components/UptimeBars";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, formatDuration, formatMonth, formatPercent, timeAgo } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { monitorTarget, type Incident, type Monitor } from "@/lib/types";
import { dailyBars, downtimeWithin, uptimePercent } from "@/lib/uptime";

export default async function MonitorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ limit?: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${id} and org_id = ${ctx.org.id}`;
  if (!m) notFound();
  const editor = can(ctx, "editor");

  // 24 months of incidents: uptime is computed from them, so long-term history survives raw-data cleanup
  const incidents = await sql<(Incident & { comments: number })[]>`
    select i.*, (select count(*)::int from incident_comments c where c.incident_id = i.id) as comments
    from incidents i where i.monitor_id = ${id}
      and coalesce(i.resolved_at, now()) > now() - interval '24 months'
    order by i.started_at desc`;
  const points = await sql<{ t: Date; ms: number | null }[]>`
    select date_bin('1 minute', checked_at, timestamptz '2000-01-01') as t, round(avg(response_ms))::int as ms
    from check_results
    where monitor_id = ${id} and checked_at > now() - interval '24 hours' and ok
    group by 1 order by 1`;
  const [stats] = await sql<{ avg: number | null; min: number | null; max: number | null }[]>`
    select round(avg(response_ms))::int as avg, min(response_ms) as min, max(response_ms) as max
    from check_results where monitor_id = ${id} and checked_at > now() - interval '24 hours' and ok`;
  const monthlyResponse = await sql<{ month: Date; avgMs: number | null }[]>`
    select date_trunc('month', day) as month, round(avg(avg_ms))::int as avg_ms
    from daily_stats where monitor_id = ${id} and day > current_date - interval '24 months'
    group by 1`;
  const channels = await sql<{ name: string; type: string }[]>`
    select c.name, c.type from alert_channels c join monitor_channels mc on mc.channel_id = c.id
    where mc.monitor_id = ${id} order by c.name`;
  const recentFailures = await sql<{ checkedAt: Date; error: string | null }[]>`
    select checked_at, error from check_results
    where monitor_id = ${id} and not ok order by checked_at desc limit 10`;

  // monthly uptime for the last 24 months (newest first), only months since the monitor exists
  const months: { start: Date; uptime: number; downtime: number; avgMs: number | null }[] = [];
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const from = Math.max(start.getTime(), m.createdAt.getTime());
    const to = Math.min(end.getTime(), Date.now());
    if (to <= from) break;
    const down = downtimeWithin(incidents, from, to);
    const avg = monthlyResponse.find((r) => r.month.getFullYear() === start.getFullYear() && r.month.getMonth() === start.getMonth());
    months.push({ start, uptime: 100 * (1 - down / ((to - from) / 1000)), downtime: down, avgMs: avg?.avgMs ?? null });
  }

  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const sslDays = m.sslExpiresAt ? Math.floor((m.sslExpiresAt.getTime() - Date.now()) / 86_400_000) : null;

  const limitHit = (await searchParams).limit === "1";
  return (
    <>
      {limitHit && <div className="card error-text" style={{ marginBottom: 16 }}>{t("monitor.limit", { n: ctx.limits.monitors })}</div>}
      {m.pausedByPlan && <div className="card small" style={{ marginBottom: 16 }}>{t("billing.pausedByPlan")}</div>}
      <div className="row between">
        <div>
          <h1 style={{ marginBottom: 4 }}>
            {m.name} <StatusBadge status={m.status} />
          </h1>
          <div className="muted mono">
            {t(`monitor.type.${m.type}`)} · {monitorTarget(m)} · {t("monitor.every", { interval: formatDuration(m.intervalSec) })}
          </div>
        </div>
        {editor && (
          <div className="row">
            <Link className="button secondary" href={`/dashboard/monitors/${m.id}/edit`}>
              {t("common.edit")}
            </Link>
            <form action={togglePause} className="inline-form">
              <input type="hidden" name="id" value={m.id} />
              <button className="secondary" type="submit">
                {m.active ? t("monitor.pause") : t("monitor.resume")}
              </button>
            </form>
            <form action={deleteMonitor} className="inline-form">
              <input type="hidden" name="id" value={m.id} />
              <button className="danger" type="submit">
                {t("common.delete")}
              </button>
            </form>
          </div>
        )}
      </div>

      {m.status === "down" && m.lastError && (
        <div className="card" style={{ marginTop: 16, borderColor: "var(--down)" }}>
          <strong className="error-text">{t("status.down")}:</strong> {m.lastError}
        </div>
      )}
      {m.status === "maintenance" && (
        <div className="card" style={{ marginTop: 16, borderColor: "var(--accent)" }}>
          {t("monitor.inMaintenance")} <Link href="/dashboard/maintenance">{t("nav.maintenance")}</Link>
        </div>
      )}

      {m.type === "heartbeat" && (
        <div className="card" style={{ marginTop: 16 }}>
          <strong>{t("monitor.heartbeatUrl")}</strong>
          <p className="muted small">
            {t("monitor.heartbeatHelp", { interval: formatDuration(m.intervalSec), grace: formatDuration(m.heartbeatGraceSec) })}
          </p>
          <div className="copy mono">
            {appUrl}/api/heartbeat/{m.heartbeatToken}
          </div>
          <div className="copy mono" style={{ marginTop: 8 }}>
            curl -fsS -m 10 --retry 3 {appUrl}/api/heartbeat/{m.heartbeatToken} &gt; /dev/null
          </div>
          <p className="muted small">
            {t("monitor.lastHeartbeat")}: {timeAgo(m.lastHeartbeatAt, locale)}
          </p>
        </div>
      )}

      {m.type === "external" && (
        <div className="card" style={{ marginTop: 16 }}>
          <strong>{t("events.urlTitle")}</strong>
          <p className="muted small">{t("events.help")}</p>
          <div className="copy mono">
            {appUrl}/api/v1/events/{m.heartbeatToken}
          </div>
          <div className="copy mono" style={{ marginTop: 8 }}>
            curl -fsS -X POST -H &quot;Content-Type: application/json&quot; -d &apos;{`{"action":"trigger","summary":"Disk full on db1","severity":"critical"}`}&apos;{" "}
            {appUrl}/api/v1/events/{m.heartbeatToken}
          </div>
          <p className="muted small">
            {t("events.formats")} <Link href="/dashboard/api">{t("nav.api")}</Link>
          </p>
        </div>
      )}

      <div className="grid-4" style={{ marginTop: 16 }}>
        <div className="stat">
          <div className="label">{t("uptime.24h")}</div>
          <div className="value">{formatPercent(uptimePercent(incidents, m.createdAt, 1), locale)}</div>
        </div>
        <div className="stat">
          <div className="label">{t("uptime.7d")}</div>
          <div className="value">{formatPercent(uptimePercent(incidents, m.createdAt, 7), locale)}</div>
        </div>
        <div className="stat">
          <div className="label">{t("uptime.30d")}</div>
          <div className="value">{formatPercent(uptimePercent(incidents, m.createdAt, 30), locale)}</div>
        </div>
        <div className="stat">
          {m.type === "ssl" ? (
            <>
              <div className="label">{t("monitor.certExpires")}</div>
              <div className={`value ${sslDays !== null && sslDays <= 14 ? "error-text" : ""}`}>
                {sslDays !== null ? t("common.days", { n: sslDays }) : "–"}
              </div>
            </>
          ) : (
            <>
              <div className="label">{t("monitor.lastCheck")}</div>
              <div className="value" style={{ fontSize: 16 }}>
                {timeAgo(m.type === "heartbeat" ? m.lastHeartbeatAt : m.lastCheckedAt, locale)}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row between">
          <strong>{t("uptime.last90")}</strong>
          <span className="muted small">{formatPercent(uptimePercent(incidents, m.createdAt, 90), locale)}</span>
        </div>
        <div style={{ marginTop: 10 }}>
          <UptimeBars bars={dailyBars(incidents, m.createdAt, 90)} />
        </div>
      </div>

      {m.type !== "heartbeat" && (
        <div className="card">
          <div className="row between">
            <strong>{t("monitor.responseTime24h")}</strong>
            <span className="muted small">
              avg {stats?.avg ?? "–"} ms · min {stats?.min ?? "–"} ms · max {stats?.max ?? "–"} ms
            </span>
          </div>
          <div style={{ marginTop: 10 }}>
            <ResponseChart points={points} emptyLabel={t("monitor.notEnoughData")} />
          </div>
        </div>
      )}

      <h2>{t("incident.title")}</h2>
      <div className="card" style={{ padding: 0 }}>
        {incidents.length === 0 ? (
          <div className="empty">{t("incident.none")}</div>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("incident.started")}</th>
                <th>{t("incident.duration")}</th>
                <th>{t("incident.cause")}</th>
                <th>{t("incident.notes")}</th>
              </tr>
            </thead>
            <tbody>
              {incidents.slice(0, 50).map((i) => (
                <tr key={i.id}>
                  <td>
                    <Link href={`/dashboard/monitors/${m.id}/incidents/${i.id}`}>{formatDate(i.startedAt, locale)}</Link>
                  </td>
                  <td>
                    {i.resolvedAt ? (
                      formatDuration((i.resolvedAt.getTime() - i.startedAt.getTime()) / 1000)
                    ) : (
                      <span className="error-text">{t("incident.ongoing")}</span>
                    )}
                  </td>
                  <td className="muted">{i.cause}</td>
                  <td className="muted small">
                    {i.rootCause ? `✓ ${t("incident.rootCause")}` : ""} {i.comments ? `💬 ${i.comments}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      <h2>{t("monitor.monthly")}</h2>
      <div className="card" style={{ padding: 0 }}>
        <Table>
          <thead>
            <tr>
              <th>{t("common.month")}</th>
              <th>{t("common.uptime")}</th>
              <th>{t("incident.downtime")}</th>
              <th>{t("monitor.avgResponse")}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((mo) => (
              <tr key={mo.start.toISOString()}>
                <td>{formatMonth(mo.start, locale)}</td>
                <td>{formatPercent(mo.uptime, locale)}</td>
                <td className="muted">{mo.downtime > 0 ? formatDuration(mo.downtime) : "–"}</td>
                <td className="muted">{mo.avgMs !== null ? `${mo.avgMs} ms` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      {recentFailures.length > 0 && (
        <>
          <h2>{t("monitor.recentFailures")}</h2>
          <div className="card" style={{ padding: 0 }}>
            <Table>
              <tbody>
                {recentFailures.map((f, idx) => (
                  <tr key={idx}>
                    <td style={{ width: 200 }}>{formatDate(f.checkedAt, locale)}</td>
                    <td className="muted">{f.error}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </>
      )}

      <h2>{t("nav.channels")}</h2>
      <div className="card">
        {channels.length === 0 ? (
          <span className="muted">{t("monitor.noChannelsAttached")}</span>
        ) : (
          channels.map((c) => (
            <div key={c.name + c.type}>
              {c.name} <span className="muted small">({c.type})</span>
            </div>
          ))
        )}
      </div>
    </>
  );
}
