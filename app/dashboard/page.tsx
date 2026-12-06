import Link from "next/link";
import { acknowledgeFromDashboard } from "@/app/actions/oncall";
import { StatusBadge } from "@/components/StatusBadge";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatPercent, timeAgo } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";
import { monitorTarget, type Monitor } from "@/lib/types";
import { incidentsSince, uptimePercent } from "@/lib/uptime";

export default async function DashboardPage() {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const monitors = await sql<Monitor[]>`select * from monitors where org_id = ${ctx.org.id} order by name`;
  const incidents = await incidentsSince(
    monitors.map((m) => m.id),
    30,
  );
  const counts = { up: 0, down: 0, paused: 0, pending: 0, maintenance: 0 };
  for (const m of monitors) counts[m.status]++;
  const openIncidents = await sql<
    { id: number; monitorId: number; monitorName: string; startedAt: Date; cause: string | null; severity: "critical" | "major" | "minor"; acknowledgedAt: Date | null }[]
  >`select i.id, i.monitor_id, m.name as monitor_name, i.started_at, i.cause, i.severity, i.acknowledged_at
    from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${ctx.org.id} and i.resolved_at is null order by i.started_at desc limit 20`;

  return (
    <>
      <div className="row between">
        <h1>{t("nav.monitors")}</h1>
        {can(ctx, "editor") && (
          <Link className="button" href="/dashboard/monitors/new">
            + {t("monitor.new")}
          </Link>
        )}
      </div>

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="stat">
          <div className="label">{t("status.up")}</div>
          <div className="value ok-text">{counts.up}</div>
        </div>
        <div className="stat">
          <div className="label">{t("status.down")}</div>
          <div className="value error-text">{counts.down}</div>
        </div>
        <div className="stat">
          <div className="label">
            {t("status.paused")} / {t("status.maintenance")}
          </div>
          <div className="value">
            {counts.paused} / {counts.maintenance}
          </div>
        </div>
        <div className="stat">
          <div className="label">{t("monitor.used")}</div>
          <div className="value">
            {monitors.length} / {ctx.limits.monitors}
          </div>
        </div>
      </div>

      {openIncidents.length > 0 && (
        <div className="card" style={{ borderColor: "var(--down)", padding: 0, marginBottom: 20 }}>
          <table>
            <tbody>
              {openIncidents.map((i) => (
                <tr key={i.id}>
                  <td>
                    <span className={`sev-${i.severity}`}>{t(`severity.${i.severity}`)}</span>
                  </td>
                  <td>
                    <Link href={`/dashboard/monitors/${i.monitorId}/incidents/${i.id}`}>{i.monitorName}</Link>
                    <div className="muted small">{i.cause}</div>
                  </td>
                  <td className="small muted">{timeAgo(i.startedAt, locale)}</td>
                  <td style={{ textAlign: "right" }}>
                    {i.acknowledgedAt ? (
                      <span className="muted small">{t("incident.statusAcked")}</span>
                    ) : can(ctx, "editor") ? (
                      <form action={acknowledgeFromDashboard}>
                        <input type="hidden" name="incidentId" value={i.id} />
                        <button className="small-btn" type="submit">
                          {t("ack.button")}
                        </button>
                      </form>
                    ) : (
                      <span className="error-text small">{t("incident.statusOpen")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {monitors.length === 0 ? (
        <div className="card empty">
          <p>{t("monitor.empty")}</p>
          {can(ctx, "editor") && (
            <Link className="button" href="/dashboard/monitors/new">
              {t("monitor.createFirst")}
            </Link>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>{t("common.status")}</th>
                <th>{t("common.name")}</th>
                <th>{t("monitor.form.type")}</th>
                <th>{t("uptime.24h")}</th>
                <th>{t("uptime.30d")}</th>
                <th>{t("monitor.response")}</th>
                <th>{t("monitor.lastCheck")}</th>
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
                    <td className="muted">{t(`monitor.type.${m.type}`)}</td>
                    <td>{formatPercent(uptimePercent(inc, m.createdAt, 1), locale)}</td>
                    <td>{formatPercent(uptimePercent(inc, m.createdAt, 30), locale)}</td>
                    <td>{m.lastResponseMs !== null ? `${m.lastResponseMs} ms` : "–"}</td>
                    <td className="muted">{timeAgo(m.type === "heartbeat" ? m.lastHeartbeatAt : m.lastCheckedAt, locale)}</td>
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
