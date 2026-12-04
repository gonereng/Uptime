import Link from "next/link";
import { notFound } from "next/navigation";
import { addStatusIncidentUpdate, deleteStatusIncident } from "@/app/actions/status-incidents";
import { ActionForm } from "@/components/ActionForm";
import { IncidentStatusSelect } from "@/components/IncidentStatusSelect";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

type Status = "investigating" | "identified" | "monitoring" | "resolved";

export default async function IncidentDetail({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [inc] = await sql<{ id: number; title: string; impact: "minor" | "major" | "critical"; status: Status; createdAt: Date }[]>`
    select id, title, impact, status, created_at from status_incidents where id = ${id} and org_id = ${ctx.org.id}`;
  if (!inc) notFound();
  const updates = await sql<{ id: number; status: Status; message: string; createdAt: Date; email: string | null }[]>`
    select u.id, u.status, u.message, u.created_at, us.email from status_incident_updates u
    left join users us on us.id = u.created_by where u.incident_id = ${id} order by u.created_at desc`;
  const pages = await sql<{ title: string; slug: string }[]>`
    select p.title, p.slug from status_pages p join status_incident_pages sip on sip.status_page_id = p.id where sip.incident_id = ${id}`;
  const editor = can(ctx, "editor");
  return (
    <>
      <Link href="/dashboard/incidents">← {t("nav.incidents")}</Link>
      <div className="row between" style={{ marginTop: 8 }}>
        <h1>
          {inc.title} <span className={`tag ${inc.impact}`}>{t(`incident.impact.${inc.impact}`)}</span>
        </h1>
        {editor && (
          <form action={deleteStatusIncident} className="inline-form">
            <input type="hidden" name="id" value={inc.id} />
            <button className="danger" type="submit">
              {t("common.delete")}
            </button>
          </form>
        )}
      </div>
      <p className="muted">
        {t("si.shownOn")}: {pages.length ? pages.map((p) => p.title).join(", ") : "–"}
      </p>

      {editor && inc.status !== "resolved" && (
        <ActionForm action={addStatusIncidentUpdate} submitLabel={t("si.postUpdate")} resetOnSuccess>
          <input type="hidden" name="id" value={inc.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="status">{t("common.status")}</label>
              <IncidentStatusSelect t={t} defaultValue={inc.status} />
            </div>
            <div className="field" style={{ alignSelf: "end" }}>
              <label className="checkbox">
                <input type="checkbox" name="notify" defaultChecked /> {t("si.notifySubscribers")}
              </label>
            </div>
          </div>
          <div className="field">
            <label htmlFor="message">{t("si.message")}</label>
            <textarea id="message" name="message" required style={{ fontFamily: "inherit" }} />
          </div>
        </ActionForm>
      )}

      <h2>{t("si.updates")}</h2>
      <div className="card">
        <div className="timeline">
          {updates.map((u) => (
            <div key={u.id} className="entry">
              <strong>{t(`incident.status.${u.status}`)}</strong>{" "}
              <span className="muted small">
                {formatDate(u.createdAt, locale)} · {u.email ?? "–"}
              </span>
              <div className="prose">{u.message}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
