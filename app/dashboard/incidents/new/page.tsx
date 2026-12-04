import { createStatusIncident } from "@/app/actions/status-incidents";
import { ActionForm } from "@/components/ActionForm";
import { IncidentStatusSelect } from "@/components/IncidentStatusSelect";
import { requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";

export default async function NewIncident() {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  const pages = await sql<{ id: number; title: string }[]>`select id, title from status_pages where org_id = ${ctx.org.id} order by title`;
  return (
    <>
      <h1>{t("si.new")}</h1>
      <ActionForm action={createStatusIncident} submitLabel={t("si.publish")}>
        <div className="field">
          <label htmlFor="title">{t("sp.title")}</label>
          <input id="title" name="title" type="text" required maxLength={200} placeholder={t("si.titlePlaceholder")} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="impact">{t("si.impact")}</label>
            <select id="impact" name="impact" defaultValue="minor">
              {(["minor", "major", "critical"] as const).map((i) => (
                <option key={i} value={i}>
                  {t(`incident.impact.${i}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="status">{t("common.status")}</label>
            <IncidentStatusSelect t={t} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="message">{t("si.message")}</label>
          <textarea id="message" name="message" required style={{ fontFamily: "inherit" }} placeholder={t("si.messagePlaceholder")} />
        </div>
        <div className="field">
          <label>{t("si.showOn")}</label>
          {pages.length === 0 && <div className="muted small">{t("sp.empty")}</div>}
          {pages.map((p) => (
            <label key={p.id} className="checkbox">
              <input type="checkbox" name="pageIds" value={p.id} defaultChecked /> {p.title}
            </label>
          ))}
        </div>
        <div className="field">
          <label className="checkbox">
            <input type="checkbox" name="notify" defaultChecked /> {t("si.notifySubscribers")}
          </label>
        </div>
      </ActionForm>
    </>
  );
}
