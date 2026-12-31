import Link from "next/link";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, formatTime } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import type { MaintenanceWindow } from "@/lib/maintenance";

export default async function MaintenancePage() {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const windows = await sql<(MaintenanceWindow & { monitors: number; active: boolean })[]>`
    select w.*, (select count(*)::int from maintenance_monitors mm where mm.window_id = w.id) as monitors,
      exists(select 1 from active_maintenance a where a.window_id = w.id) as active
    from maintenance_windows w where w.org_id = ${ctx.org.id}
    order by (w.recurrence = 'none' and w.ends_at < now()), w.starts_at desc`;
  return (
    <>
      <div className="row between">
        <h1>{t("nav.maintenance")}</h1>
        {can(ctx, "editor") && (
          <Link className="button" href="/dashboard/maintenance/new">
            + {t("mw.new")}
          </Link>
        )}
      </div>
      <p className="muted">{t("mw.intro")}</p>
      <div className="card" style={{ padding: 0 }}>
        {windows.length === 0 ? (
          <div className="empty">{t("mw.empty")}</div>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("sp.title")}</th>
                <th>{t("mw.when")}</th>
                <th>{t("nav.monitors")}</th>
                <th>{t("common.status")}</th>
              </tr>
            </thead>
            <tbody>
              {windows.map((w) => {
                const past = w.recurrence === "none" && w.endsAt.getTime() < Date.now();
                return (
                  <tr key={w.id} style={{ opacity: past ? 0.6 : 1 }}>
                    <td>{can(ctx, "editor") ? <Link href={`/dashboard/maintenance/${w.id}`}>{w.title}</Link> : w.title}</td>
                    <td className="muted small">
                      {w.recurrence === "none"
                        ? `${formatDate(w.startsAt, locale)} – ${formatDate(w.endsAt, locale)}`
                        : `${t(w.recurrence === "daily" ? "mw.daily" : "mw.weekly")}, ${formatTime(w.startsAt, locale)}–${formatTime(w.endsAt, locale)}`}
                    </td>
                    <td>{w.monitors}</td>
                    <td>
                      {w.active ? (
                        <span className="badge maintenance">{t("mw.activeNow")}</span>
                      ) : past ? (
                        <span className="muted">{t("mw.finished")}</span>
                      ) : (
                        <span className="muted">{t("mw.scheduled")}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </div>
    </>
  );
}
