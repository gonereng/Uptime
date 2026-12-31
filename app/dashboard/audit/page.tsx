import { saveOrgSecurity } from "@/app/actions/security";
import { ActionForm } from "@/components/ActionForm";
import { Table } from "@/components/Table";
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
  const [org] = await sql<{ require2fa: boolean; auditRetentionDays: number; without2fa: number }[]>`
    select require_2fa, audit_retention_days,
      (select count(*)::int from memberships m join users u on u.id = m.user_id
       where m.org_id = orgs.id and u.totp_enabled_at is null) as without2fa
    from orgs where id = ${ctx.org.id}`;
  return (
    <>
      <h1>{t("security.title")}</h1>
      {ctx.limits.enterprise ? (
        <ActionForm action={saveOrgSecurity} submitLabel={t("common.save")}>
          <div className="field">
            <label className="checkbox">
              <input type="checkbox" name="require2fa" defaultChecked={org.require2fa} /> {t("security.require2fa")}
            </label>
            <div className="hint">{t("security.require2faHint", { n: org.without2fa })}</div>
          </div>
          <div className="field">
            <label htmlFor="auditRetentionDays">{t("security.retention")}</label>
            <select id="auditRetentionDays" name="auditRetentionDays" defaultValue={org.auditRetentionDays}>
              {[90, 180, 365, 730, 1095, 0].map((d) => (
                <option key={d} value={d}>
                  {d === 0 ? t("security.forever") : t("reports.days", { n: d })}
                </option>
              ))}
            </select>
          </div>
        </ActionForm>
      ) : (
        <p className="muted small">{t("enterprise.upsell")}</p>
      )}

      <div className="row between">
        <h2>{t("nav.audit")}</h2>
        <a className="button secondary small-btn" href="/api/audit/csv">
          CSV
        </a>
      </div>
      <p className="muted">{t("audit.intro")}</p>
      <div className="card" style={{ padding: 0 }}>
        {rows.length === 0 ? (
          <div className="empty">{t("audit.empty")}</div>
        ) : (
          <Table title={2}>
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
          </Table>
        )}
      </div>
    </>
  );
}
