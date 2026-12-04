import { requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

export default async function AuditPage() {
  const ctx = await requirePageRole("admin");
  const { t, locale } = await getT();
  const rows = await sql<{ id: number; action: string; details: Record<string, unknown>; createdAt: Date; email: string | null }[]>`
    select a.id, a.action, a.details, a.created_at, u.email from audit_log a left join users u on u.id = a.user_id
    where a.org_id = ${ctx.org.id} order by a.created_at desc limit 500`;
  return (
    <>
      <h1>{t("nav.audit")}</h1>
      <p className="muted">{t("audit.intro")}</p>
      <div className="card" style={{ padding: 0 }}>
        {rows.length === 0 ? (
          <div className="empty">{t("audit.empty")}</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>{t("audit.when")}</th>
                <th>{t("audit.who")}</th>
                <th>{t("audit.action")}</th>
                <th>{t("audit.details")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="muted small" style={{ whiteSpace: "nowrap" }}>
                    {formatDate(r.createdAt, locale)}
                  </td>
                  <td className="small">{r.email ?? "–"}</td>
                  <td className="mono small">{r.action}</td>
                  <td className="muted small mono">
                    {Object.entries(r.details)
                      .map(([k, v]) => `${k}=${v}`)
                      .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
