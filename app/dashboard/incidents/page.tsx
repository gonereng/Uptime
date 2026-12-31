import Link from "next/link";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

export default async function IncidentsPage() {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const incidents = await sql<{ id: number; title: string; impact: "minor"; status: "resolved"; createdAt: Date; updates: number }[]>`
    select i.id, i.title, i.impact, i.status, i.created_at,
      (select count(*)::int from status_incident_updates u where u.incident_id = i.id) as updates
    from status_incidents i where i.org_id = ${ctx.org.id} order by i.created_at desc limit 200`;
  return (
    <>
      <div className="row between">
        <h1>{t("nav.incidents")}</h1>
        {can(ctx, "editor") && (
          <Link className="button" href="/dashboard/incidents/new">
            + {t("si.new")}
          </Link>
        )}
      </div>
      <p className="muted">{t("si.intro")}</p>
      <div className="card" style={{ padding: 0 }}>
        {incidents.length === 0 ? (
          <div className="empty">{t("si.empty")}</div>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("sp.title")}</th>
                <th>{t("si.impact")}</th>
                <th>{t("common.status")}</th>
                <th>{t("incident.started")}</th>
                <th>{t("si.updates")}</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((i) => (
                <tr key={i.id}>
                  <td>
                    <Link href={`/dashboard/incidents/${i.id}`}>{i.title}</Link>
                  </td>
                  <td>
                    <span className={`tag ${i.impact}`}>{t(`incident.impact.${i.impact}`)}</span>
                  </td>
                  <td className={i.status === "resolved" ? "ok-text" : "error-text"}>{t(`incident.status.${i.status}`)}</td>
                  <td className="muted">{formatDate(i.createdAt, locale)}</td>
                  <td>{i.updates}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </>
  );
}
