import Link from "next/link";
import { notFound } from "next/navigation";
import { addIncidentComment, saveRootCause } from "@/app/actions/monitors";
import { ActionForm } from "@/components/ActionForm";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, formatDuration } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import type { Incident } from "@/lib/types";

export default async function IncidentPage({ params }: { params: Promise<{ id: string; incidentId: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const p = await params;
  const [inc] = await sql<(Incident & { monitorName: string })[]>`
    select i.*, m.name as monitor_name from incidents i join monitors m on m.id = i.monitor_id
    where i.id = ${Number(p.incidentId)} and m.id = ${Number(p.id)} and m.org_id = ${ctx.org.id}`;
  if (!inc) notFound();
  const comments = await sql<{ id: number; body: string; createdAt: Date; email: string | null }[]>`
    select c.id, c.body, c.created_at, u.email from incident_comments c left join users u on u.id = c.user_id
    where c.incident_id = ${inc.id} order by c.created_at`;
  const editor = can(ctx, "editor");
  return (
    <>
      <Link href={`/dashboard/monitors/${inc.monitorId}`}>← {inc.monitorName}</Link>
      <h1 style={{ marginTop: 8 }}>{t("incident.detailTitle", { date: formatDate(inc.startedAt, locale) })}</h1>
      <div className="card">
        <p>
          <strong>{t("incident.cause")}:</strong> {inc.cause}
        </p>
        <p>
          <strong>{t("incident.duration")}:</strong>{" "}
          {inc.resolvedAt ? formatDuration((inc.resolvedAt.getTime() - inc.startedAt.getTime()) / 1000) : t("incident.ongoing")}
        </p>
      </div>

      <h2>{t("incident.rootCause")}</h2>
      {editor ? (
        <ActionForm action={saveRootCause} submitLabel={t("common.save")}>
          <input type="hidden" name="incidentId" value={inc.id} />
          <div className="field">
            <textarea name="rootCause" defaultValue={inc.rootCause ?? ""} placeholder={t("incident.rootCausePlaceholder")} style={{ fontFamily: "inherit" }} />
          </div>
        </ActionForm>
      ) : (
        <div className="card prose">{inc.rootCause ?? "–"}</div>
      )}

      <h2>{t("incident.comments")}</h2>
      <div className="card">
        {comments.length === 0 && <p className="muted">{t("incident.noComments")}</p>}
        <div className="timeline">
          {comments.map((c) => (
            <div key={c.id} className="entry">
              <div className="small muted">
                {c.email ?? "–"} · {formatDate(c.createdAt, locale)}
              </div>
              <div className="prose">{c.body}</div>
            </div>
          ))}
        </div>
      </div>
      {editor && (
        <ActionForm action={addIncidentComment} submitLabel={t("incident.addComment")} resetOnSuccess>
          <input type="hidden" name="incidentId" value={inc.id} />
          <div className="field">
            <textarea name="body" required style={{ fontFamily: "inherit" }} />
          </div>
        </ActionForm>
      )}
    </>
  );
}
