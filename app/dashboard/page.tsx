import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatPercent, timeAgo } from "@/lib/format";
import { MONITOR_TYPE_LABELS, monitorTarget, type Monitor } from "@/lib/types";
import { incidentsSince, uptimePercent } from "@/lib/uptime";
import { MAX_MONITORS_PER_USER } from "@/lib/validation";

export default async function DashboardPage() {
  const user = await requireUser();
  const monitors = await sql<Monitor[]>`select * from monitors where user_id = ${user.id} order by name`;
  const incidents = await incidentsSince(
    monitors.map((m) => m.id),
    30,
  );
  const counts = { up: 0, down: 0, paused: 0, pending: 0 };
  for (const m of monitors) counts[m.status]++;

  return (
    <>
      <div className="row between">
        <h1>Monitors</h1>
        <Link className="button" href="/dashboard/monitors/new">
          + New monitor
        </Link>
      </div>

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="stat">
          <div className="label">Up</div>
          <div className="value ok-text">{counts.up}</div>
        </div>
        <div className="stat">
          <div className="label">Down</div>
          <div className="value error-text">{counts.down}</div>
        </div>
        <div className="stat">
          <div className="label">Paused</div>
          <div className="value">{counts.paused}</div>
        </div>
        <div className="stat">
          <div className="label">Used</div>
          <div className="value">
            {monitors.length} / {MAX_MONITORS_PER_USER}
          </div>
        </div>
      </div>

      {monitors.length === 0 ? (
        <div className="card empty">
          <p>No monitors yet.</p>
          <Link className="button" href="/dashboard/monitors/new">
            Create your first monitor
          </Link>
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Name</th>
                <th>Type</th>
                <th>Uptime 24h</th>
                <th>Uptime 30d</th>
                <th>Response</th>
                <th>Last check</th>
              </tr>
            </thead>
            <tbody>
              {monitors.map((m) => {
                const inc = incidents.get(m.id) ?? [];
                return (
                  <tr key={m.id}>
                    <td>
                      <StatusBadge status={m.status} />
                    </td>
                    <td>
                      <Link href={`/dashboard/monitors/${m.id}`}>{m.name}</Link>
                      <div className="muted small mono">{monitorTarget(m)}</div>
                    </td>
                    <td className="muted">{MONITOR_TYPE_LABELS[m.type]}</td>
                    <td>{formatPercent(uptimePercent(inc, m.activatedAt, 1))}</td>
                    <td>{formatPercent(uptimePercent(inc, m.activatedAt, 30))}</td>
                    <td>{m.lastResponseMs !== null ? `${m.lastResponseMs} ms` : "–"}</td>
                    <td className="muted">
                      {timeAgo(m.type === "heartbeat" ? m.lastHeartbeatAt : m.lastCheckedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
