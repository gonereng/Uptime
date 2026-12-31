import Link from "next/link";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { Table } from "@/components/Table";
import { getCtx } from "@/lib/auth";
import { formatDuration, formatPercent } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { incidentReport, REPORT_PERIODS, reportDays } from "@/lib/reports";
import { SEVERITIES } from "@/lib/types";

const dur = (s: number | null) => (s === null ? "–" : formatDuration(Math.round(s)));

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  if (!ctx.limits.enterprise) {
    return (
      <>
        <h1>{t("reports.title")}</h1>
        <EnterpriseUpsell t={t} />
      </>
    );
  }
  const days = reportDays((await searchParams).days);
  const r = await incidentReport(ctx.org.id, days);
  const sev = (s: string) => r.bySeverity.find((x) => x.severity === s)?.count ?? 0;

  return (
    <>
      <div className="row between">
        <h1>{t("reports.title")}</h1>
        <div className="row">
          {REPORT_PERIODS.map((d) => (
            <Link key={d} className={`button ${d === days ? "" : "secondary"} small-btn`} href={`/dashboard/reports?days=${d}`}>
              {t("reports.days", { n: d })}
            </Link>
          ))}
          <a className="button secondary small-btn" href={`/api/reports/csv?days=${days}`}>
            CSV
          </a>
        </div>
      </div>

      <div className="grid-4" style={{ margin: "16px 0 20px" }}>
        <div className="stat">
          <div className="label">{t("reports.incidents")}</div>
          <div className="value">{r.totals.incidents}</div>
          <div className="muted small">
            {SEVERITIES.map((s) => `${t(`severity.${s}`)} ${sev(s)}`).join(" · ")}
          </div>
        </div>
        <div className="stat">
          <div className="label">{t("reports.mtta")}</div>
          <div className="value">{dur(r.totals.mttaSec)}</div>
          <div className="muted small">{t("reports.ackedOf", { n: r.totals.acked, total: r.totals.incidents })}</div>
        </div>
        <div className="stat">
          <div className="label">{t("reports.mttr")}</div>
          <div className="value">{dur(r.totals.mttrSec)}</div>
        </div>
        <div className="stat">
          <div className="label">{t("reports.downtime")}</div>
          <div className="value">{dur(r.monitors.reduce((a, m) => a + m.downtimeSec, 0))}</div>
        </div>
      </div>

      <h2>{t("reports.perMonitor")}</h2>
      <div className="card" style={{ padding: 0 }}>
        <Table>
          <thead>
            <tr>
              <th>{t("monitor.form.name")}</th>
              <th>{t("reports.uptime")}</th>
              <th>{t("reports.incidents")}</th>
              <th>{t("reports.downtime")}</th>
              <th>{t("reports.mtta")}</th>
              <th>{t("reports.mttr")}</th>
            </tr>
          </thead>
          <tbody>
            {r.monitors.map((m) => (
              <tr key={m.id}>
                <td>
                  <Link href={`/dashboard/monitors/${m.id}`}>{m.name}</Link>
                </td>
                <td>{formatPercent(m.uptime, locale)}</td>
                <td>{m.incidents}</td>
                <td>{dur(m.downtimeSec)}</td>
                <td>{dur(m.mttaSec)}</td>
                <td>{dur(m.mttrSec)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <h2>{t("reports.load")}</h2>
      <p className="muted small">{t("reports.loadHint")}</p>
      <div className="card" style={{ padding: 0 }}>
        <Table>
          <thead>
            <tr>
              <th>{t("escalation.users")}</th>
              <th>{t("reports.pages")}</th>
              <th>{t("reports.outOfHours")}</th>
              <th>{t("reports.acks")}</th>
            </tr>
          </thead>
          <tbody>
            {r.people.map((p) => (
              <tr key={p.id}>
                <td>{p.email}</td>
                <td>{p.pages}</td>
                <td>{p.outOfHours}</td>
                <td>{p.acks}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </>
  );
}
