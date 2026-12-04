import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteMonitor, togglePause } from "@/app/actions/monitors";
import { ResponseChart } from "@/components/ResponseChart";
import { StatusBadge } from "@/components/StatusBadge";
import { UptimeBars } from "@/components/UptimeBars";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, formatDuration, formatPercent, timeAgo } from "@/lib/format";
import { MONITOR_TYPE_LABELS, monitorTarget, type Incident, type Monitor } from "@/lib/types";
import { dailyBars, uptimePercent } from "@/lib/uptime";

export default async function MonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${id} and user_id = ${user.id}`;
  if (!m) notFound();

  const incidents = await sql<Incident[]>`
    select * from incidents where monitor_id = ${id}
      and coalesce(resolved_at, now()) > now() - interval '90 days'
    order by started_at desc`;
  const points = await sql<{ t: Date; ms: number | null }[]>`
    select date_bin('1 minute', checked_at, timestamptz '2000-01-01') as t, round(avg(response_ms))::int as ms
    from check_results
    where monitor_id = ${id} and checked_at > now() - interval '24 hours' and ok
    group by 1 order by 1`;
  const [stats] = await sql<{ avg: number | null; min: number | null; max: number | null }[]>`
    select round(avg(response_ms))::int as avg, min(response_ms) as min, max(response_ms) as max
    from check_results where monitor_id = ${id} and checked_at > now() - interval '24 hours' and ok`;
  const channels = await sql<{ name: string; type: string }[]>`
    select c.name, c.type from alert_channels c join monitor_channels mc on mc.channel_id = c.id
    where mc.monitor_id = ${id} order by c.name`;
  const recentFailures = await sql<{ checkedAt: Date; error: string | null; statusCode: number | null }[]>`
    select checked_at, error, status_code from check_results
    where monitor_id = ${id} and not ok order by checked_at desc limit 10`;

  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const sslDays = m.sslExpiresAt ? Math.floor((m.sslExpiresAt.getTime() - Date.now()) / 86_400_000) : null;

  return (
    <>
      <div className="row between">
        <div>
          <h1 style={{ marginBottom: 4 }}>
            {m.name} <StatusBadge status={m.status} />
          </h1>
          <div className="muted mono">
            {MONITOR_TYPE_LABELS[m.type]} · {monitorTarget(m)} · every {formatDuration(m.intervalSec)}
          </div>
        </div>
        <div className="row">
          <Link className="button secondary" href={`/dashboard/monitors/${m.id}/edit`}>
            Edit
          </Link>
          <form action={togglePause} className="inline-form">
            <input type="hidden" name="id" value={m.id} />
            <button className="secondary" type="submit">
              {m.active ? "Pause" : "Resume"}
            </button>
          </form>
          <form action={deleteMonitor} className="inline-form">
            <input type="hidden" name="id" value={m.id} />
            <button className="danger" type="submit">
              Delete
            </button>
          </form>
        </div>
      </div>

      {m.status === "down" && m.lastError && (
        <div className="card" style={{ marginTop: 16, borderColor: "var(--down)" }}>
          <strong className="error-text">Down:</strong> {m.lastError}
        </div>
      )}

      {m.type === "heartbeat" && (
        <div className="card" style={{ marginTop: 16 }}>
          <strong>Heartbeat URL</strong>
          <p className="muted small">
            Send a GET or POST request to this URL at least every {formatDuration(m.intervalSec)} (plus{" "}
            {formatDuration(m.heartbeatGraceSec)} grace). Example cron line:
          </p>
          <div className="copy mono">
            {appUrl}/api/heartbeat/{m.heartbeatToken}
          </div>
          <div className="copy mono" style={{ marginTop: 8 }}>
            curl -fsS -m 10 --retry 3 {appUrl}/api/heartbeat/{m.heartbeatToken} &gt; /dev/null
          </div>
          <p className="muted small">Last heartbeat: {timeAgo(m.lastHeartbeatAt)}</p>
        </div>
      )}

      <div className="grid-4" style={{ marginTop: 16 }}>
        <div className="stat">
          <div className="label">Uptime 24h</div>
          <div className="value">{formatPercent(uptimePercent(incidents, m.activatedAt, 1))}</div>
        </div>
        <div className="stat">
          <div className="label">Uptime 7d</div>
          <div className="value">{formatPercent(uptimePercent(incidents, m.activatedAt, 7))}</div>
        </div>
        <div className="stat">
          <div className="label">Uptime 30d</div>
          <div className="value">{formatPercent(uptimePercent(incidents, m.activatedAt, 30))}</div>
        </div>
        <div className="stat">
          {m.type === "ssl" ? (
            <>
              <div className="label">Certificate expires</div>
              <div className={`value ${sslDays !== null && sslDays <= 14 ? "error-text" : ""}`}>
                {sslDays !== null ? `${sslDays} days` : "–"}
              </div>
            </>
          ) : (
            <>
              <div className="label">Last check</div>
              <div className="value" style={{ fontSize: 16 }}>
                {timeAgo(m.type === "heartbeat" ? m.lastHeartbeatAt : m.lastCheckedAt)}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row between">
          <strong>Last 90 days</strong>
          <span className="muted small">{formatPercent(uptimePercent(incidents, m.activatedAt, 90))}</span>
        </div>
        <div style={{ marginTop: 10 }}>
          <UptimeBars bars={dailyBars(incidents, m.activatedAt, 90)} />
        </div>
      </div>

      {m.type !== "heartbeat" && (
        <div className="card">
          <div className="row between">
            <strong>Response time (24h)</strong>
            <span className="muted small">
              avg {stats?.avg ?? "–"} ms · min {stats?.min ?? "–"} ms · max {stats?.max ?? "–"} ms
            </span>
          </div>
          <div style={{ marginTop: 10 }}>
            <ResponseChart points={points} />
          </div>
        </div>
      )}

      <h2>Incidents</h2>
      <div className="card" style={{ padding: 0 }}>
        {incidents.length === 0 ? (
          <div className="empty">No incidents in the last 90 days. 🎉</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Duration</th>
                <th>Cause</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((i) => (
                <tr key={i.id}>
                  <td>{formatDate(i.startedAt)}</td>
                  <td>
                    {i.resolvedAt ? (
                      formatDuration((i.resolvedAt.getTime() - i.startedAt.getTime()) / 1000)
                    ) : (
                      <span className="error-text">ongoing</span>
                    )}
                  </td>
                  <td className="muted">{i.cause}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {recentFailures.length > 0 && (
        <>
          <h2>Recent failed checks</h2>
          <div className="card" style={{ padding: 0 }}>
            <table>
              <tbody>
                {recentFailures.map((f, idx) => (
                  <tr key={idx}>
                    <td style={{ width: 200 }}>{formatDate(f.checkedAt)}</td>
                    <td className="muted">{f.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>Alerts</h2>
      <div className="card">
        {channels.length === 0 ? (
          <span className="muted">
            No alert channels attached. <Link href={`/dashboard/monitors/${m.id}/edit`}>Add one</Link> to get notified.
          </span>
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
