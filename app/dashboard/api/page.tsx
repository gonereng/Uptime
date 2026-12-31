import { createApiKey, revokeApiKey } from "@/app/actions/apikeys";
import { ActionForm } from "@/components/ActionForm";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { Table } from "@/components/Table";
import { requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, timeAgo } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/api/v1/monitors", "viewer"],
  ["POST", "/api/v1/monitors", "editor"],
  ["GET", "/api/v1/monitors/{id}", "viewer"],
  ["DELETE", "/api/v1/monitors/{id}", "editor"],
  ["POST", "/api/v1/monitors/{id}/pause", "editor"],
  ["POST", "/api/v1/monitors/{id}/resume", "editor"],
  ["GET", "/api/v1/incidents?status=open|all&limit=50", "viewer"],
  ["POST", "/api/v1/incidents/{id}/acknowledge", "editor"],
  ["POST", "/api/v1/incidents/{id}/resolve", "editor"],
  ["GET", "/api/v1/oncall", "viewer"],
];

export default async function ApiPage() {
  const ctx = await requirePageRole("admin");
  const { t, locale } = await getT();
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const keys = await sql<{ id: number; name: string; prefix: string; role: string; createdAt: Date; lastUsedAt: Date | null; email: string | null }[]>`
    select k.id, k.name, k.prefix, k.role, k.created_at, k.last_used_at, u.email
    from api_keys k left join users u on u.id = k.created_by where k.org_id = ${ctx.org.id} order by k.created_at desc`;

  return (
    <>
      <h1>{t("api.title")}</h1>
      <p className="muted">{t("api.intro")}</p>
      {!ctx.limits.enterprise ? (
        <EnterpriseUpsell t={t} />
      ) : (
        <>
          {keys.length > 0 && (
            <div className="card" style={{ padding: 0 }}>
              <Table>
                <thead>
                  <tr>
                    <th>{t("api.name")}</th>
                    <th>{t("api.key")}</th>
                    <th>{t("api.role")}</th>
                    <th>{t("api.lastUsed")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td>
                        {k.name}
                        <div className="muted small">
                          {k.email ?? "–"} · {formatDate(k.createdAt, locale)}
                        </div>
                      </td>
                      <td className="mono small">uk_{k.prefix}_…</td>
                      <td>{t(k.role === "editor" ? "api.roleEditor" : "api.roleViewer")}</td>
                      <td className="small muted">{k.lastUsedAt ? timeAgo(k.lastUsedAt, locale) : t("api.never")}</td>
                      <td style={{ textAlign: "right" }}>
                        <form action={revokeApiKey}>
                          <input type="hidden" name="id" value={k.id} />
                          <button className="danger small-btn" type="submit">
                            {t("api.revoke")}
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          <h2>{t("api.newKey")}</h2>
          <ActionForm action={createApiKey} submitLabel={t("api.create")}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">{t("api.name")}</label>
                <input id="name" name="name" type="text" required maxLength={100} placeholder="Terraform, CI, Grafana …" />
              </div>
              <div className="field">
                <label htmlFor="role">{t("api.role")}</label>
                <select id="role" name="role" defaultValue="viewer">
                  <option value="viewer">{t("api.roleViewer")}</option>
                  <option value="editor">{t("api.roleEditor")}</option>
                </select>
              </div>
            </div>
            <p className="muted small">{t("api.shownOnce")}</p>
          </ActionForm>
        </>
      )}

      <h2>{t("api.docs")}</h2>
      <div className="card">
        <p className="small">{t("api.authHelp")}</p>
        <div className="copy mono small">curl -H &quot;Authorization: Bearer uk_…&quot; {appUrl}/api/v1/monitors</div>
        <Table>
          <tbody>
            {ENDPOINTS.map(([method, path, role]) => (
              <tr key={method + path}>
                <td className="mono small" style={{ width: 70 }}>
                  {method}
                </td>
                <td className="mono small">{path}</td>
                <td className="small muted">{t(role === "editor" ? "api.roleEditor" : "api.roleViewer")}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="small" style={{ marginTop: 12 }}>
          {t("api.createExample")}
        </p>
        <pre className="codes code-block small">{`curl -X POST -H "Authorization: Bearer uk_…" -H "Content-Type: application/json" \\
  -d '{"name":"Shop","type":"http","url":"https://shop.example.de","interval_sec":60}' \\
  ${appUrl}/api/v1/monitors`}</pre>
      </div>

      <h2>{t("events.title")}</h2>
      <div className="card">
        <p className="small">{t("events.intro")}</p>
        <ul className="small">
          <li>
            <strong>Prometheus Alertmanager:</strong> <span className="mono">webhook_configs: [{"{ url: <events-url> }"}]</span>
          </li>
          <li>
            <strong>Grafana:</strong> {t("events.grafana")}
          </li>
          <li>
            <strong>{t("events.generic")}:</strong>
          </li>
        </ul>
        <pre className="codes code-block small">{`POST ${appUrl}/api/v1/events/<token>
{"action": "trigger", "summary": "Disk full on db1", "severity": "critical"}
{"action": "resolve"}`}</pre>
        <p className="muted small">{t("events.severityHelp")}</p>
      </div>
    </>
  );
}
