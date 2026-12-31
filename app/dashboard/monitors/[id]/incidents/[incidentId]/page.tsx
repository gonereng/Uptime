import Link from "next/link";
import { notFound } from "next/navigation";
import { addActionItem, deleteActionItem, resolveExternal, saveResponse, savePostmortem, toggleActionItem } from "@/app/actions/incidents";
import { addIncidentComment } from "@/app/actions/monitors";
import { acknowledgeFromDashboard } from "@/app/actions/oncall";
import { ActionForm } from "@/components/ActionForm";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, formatDay, formatDuration } from "@/lib/format";
import type { TFn } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { SEVERITIES, type Incident } from "@/lib/types";

type Event = { id: number; kind: string; userId: number | null; details: Record<string, unknown>; createdAt: Date };

function eventText(e: Event, t: TFn, email: (id: unknown) => string): string {
  const d = e.details;
  switch (e.kind) {
    case "notified": {
      const who = [...((d.users as string[]) ?? []), ...((d.channels as string[]) ?? [])].join(", ") || "–";
      return t("timeline.notified", { level: String(d.level), who });
    }
    case "acknowledged":
      return t("timeline.acknowledged", { who: e.userId ? email(e.userId) : t("ack.viaLink") });
    case "severity":
      return t("timeline.severity", { who: email(e.userId), to: t(`severity.${d.to as "major"}`) });
    case "assigned":
      return d.assigneeId ? t("timeline.assigned", { who: email(e.userId), to: email(d.assigneeId) }) : t("timeline.unassigned", { who: email(e.userId) });
    case "postmortem":
      return t("timeline.postmortem", { who: email(e.userId) });
    case "resolved_by_event":
      return t("timeline.resolvedByEvent");
    case "resolved_manually":
      return t("timeline.resolvedManually", { who: email(e.userId) });
    default:
      return e.kind;
  }
}

export default async function IncidentPage({ params }: { params: Promise<{ id: string; incidentId: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const p = await params;
  const [inc] = await sql<(Incident & { monitorName: string; monitorType: string })[]>`
    select i.*, m.name as monitor_name, m.type as monitor_type from incidents i join monitors m on m.id = i.monitor_id
    where i.id = ${Number(p.incidentId)} and m.id = ${Number(p.id)} and m.org_id = ${ctx.org.id}`;
  if (!inc) notFound();
  const [comments, events, members, items] = await Promise.all([
    sql<{ id: number; body: string; createdAt: Date; email: string | null }[]>`
      select c.id, c.body, c.created_at, u.email from incident_comments c left join users u on u.id = c.user_id
      where c.incident_id = ${inc.id} order by c.created_at`,
    sql<Event[]>`select id, kind, user_id, details, created_at from incident_events
                 where incident_id = ${inc.id} and kind not in ('triggered', 'resolved') order by created_at`,
    sql<{ id: number; email: string }[]>`
      select u.id, u.email from memberships m join users u on u.id = m.user_id where m.org_id = ${ctx.org.id} order by u.email`,
    sql<{ id: number; title: string; ownerId: number | null; dueOn: string | null; doneAt: Date | null }[]>`
      select id, title, owner_id, due_on::text as due_on, done_at from action_items where incident_id = ${inc.id} order by created_at`,
  ]);
  const email = (id: unknown) => members.find((m) => m.id === Number(id))?.email ?? "–";
  const editor = can(ctx, "editor");
  const open = !inc.resolvedAt;

  // one timeline: start, events, comments, end
  const timeline: { at: Date; text: string; body?: string }[] = [
    { at: inc.startedAt, text: t("timeline.started", { cause: inc.cause ?? "?" }) },
    ...events.map((e) => ({ at: e.createdAt, text: eventText(e, t, email) })),
    ...comments.map((c) => ({ at: c.createdAt, text: t("timeline.comment", { who: c.email ?? "–" }), body: c.body })),
    ...(inc.resolvedAt ? [{ at: inc.resolvedAt, text: t("timeline.resolved") }] : []),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const status = !open ? t("incident.statusResolved") : inc.acknowledgedAt ? t("incident.statusAcked") : t("incident.statusOpen");

  return (
    <>
      <Link href={`/dashboard/monitors/${inc.monitorId}`}>← {inc.monitorName}</Link>
      <div className="row between" style={{ marginTop: 8 }}>
        <h1>{t("incident.detailTitle", { date: formatDate(inc.startedAt, locale) })}</h1>
        <a className="button secondary" href={`/api/incidents/${inc.id}/postmortem`}>
          {t("postmortem.export")}
        </a>
      </div>
      <div className="card">
        <div className="row" style={{ gap: 24 }}>
          <span>
            <strong>{status}</strong>
          </span>
          <span className={`sev-${inc.severity}`}>
            {t("incident.severity")}: {t(`severity.${inc.severity}`)}
          </span>
          <span>
            {t("incident.assignee")}: {inc.assigneeId ? email(inc.assigneeId) : "–"}
          </span>
          <span>
            {t("incident.duration")}:{" "}
            {formatDuration(((inc.resolvedAt ?? new Date()).getTime() - inc.startedAt.getTime()) / 1000)}
            {open && ` (${t("incident.ongoing")})`}
          </span>
        </div>
        {inc.acknowledgedAt && (
          <p className="muted small">
            {t("timeline.acknowledged", { who: inc.acknowledgedBy ? email(inc.acknowledgedBy) : t("ack.viaLink") })} ·{" "}
            {formatDate(inc.acknowledgedAt, locale)} ({t("incident.tta", { d: formatDuration((inc.acknowledgedAt.getTime() - inc.startedAt.getTime()) / 1000) })})
          </p>
        )}
        {editor && open && (
          <div className="row" style={{ marginTop: 8 }}>
            {!inc.acknowledgedAt && (
              <form action={acknowledgeFromDashboard}>
                <input type="hidden" name="incidentId" value={inc.id} />
                <button type="submit">{t("ack.button")}</button>
              </form>
            )}
            {inc.monitorType === "external" && (
              <form action={resolveExternal}>
                <input type="hidden" name="incidentId" value={inc.id} />
                <button className="secondary" type="submit">
                  {t("incident.resolve")}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {editor && (
        <ActionForm action={saveResponse} submitLabel={t("common.save")}>
          <input type="hidden" name="incidentId" value={inc.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="severity">{t("incident.severity")}</label>
              <select id="severity" name="severity" defaultValue={inc.severity}>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {t(`severity.${s}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="assigneeId">{t("incident.assignee")}</label>
              <select id="assigneeId" name="assigneeId" defaultValue={inc.assigneeId ?? ""}>
                <option value="">–</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.email}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </ActionForm>
      )}

      <h2>{t("timeline.title")}</h2>
      <div className="card">
        {timeline.map((e, i) => (
          <div className="timeline-item" key={i}>
            <div className="when">{formatDate(e.at, locale)}</div>
            <div>
              <div>{e.text}</div>
              {e.body && <div className="prose small">{e.body}</div>}
            </div>
          </div>
        ))}
      </div>
      {editor && (
        <ActionForm action={addIncidentComment} submitLabel={t("incident.addComment")} resetOnSuccess>
          <input type="hidden" name="incidentId" value={inc.id} />
          <div className="field">
            <textarea name="body" required placeholder={t("incident.commentPlaceholder")} style={{ fontFamily: "inherit" }} />
          </div>
        </ActionForm>
      )}

      <h2>{t("postmortem.title")}</h2>
      {editor ? (
        <ActionForm action={savePostmortem} submitLabel={t("common.save")}>
          <input type="hidden" name="incidentId" value={inc.id} />
          {(
            [
              ["summary", inc.summary],
              ["impact", inc.impact],
              ["rootCause", inc.rootCause],
              ["resolution", inc.resolution],
              ["lessons", inc.lessons],
            ] as const
          ).map(([k, val]) => (
            <div className="field" key={k}>
              <label htmlFor={k}>{t(`postmortem.${k}`)}</label>
              <textarea id={k} name={k} defaultValue={val ?? ""} placeholder={t(`postmortem.${k}Hint`)} style={{ fontFamily: "inherit" }} />
            </div>
          ))}
        </ActionForm>
      ) : (
        <div className="card">
          {(["summary", "impact", "rootCause", "resolution", "lessons"] as const).map((k) => (
            <div key={k}>
              <strong>{t(`postmortem.${k}`)}</strong>
              <p className="prose">{inc[k] ?? "–"}</p>
            </div>
          ))}
        </div>
      )}

      <h2>{t("actions.title")}</h2>
      {!ctx.limits.enterprise ? (
        <p className="muted small">{t("enterprise.upsell")}</p>
      ) : (
        <>
          {items.length > 0 && (
            <div className="card" style={{ padding: 0 }}>
              <Table>
                <tbody>
                  {items.map((a) => (
                    <tr key={a.id}>
                      <td style={{ width: 40 }}>
                        {editor ? (
                          <form action={toggleActionItem}>
                            <input type="hidden" name="id" value={a.id} />
                            <button className="secondary small-btn" type="submit" aria-label={t("actions.toggle")}>
                              {a.doneAt ? "✓" : "○"}
                            </button>
                          </form>
                        ) : a.doneAt ? (
                          "✓"
                        ) : (
                          "○"
                        )}
                      </td>
                      <td style={a.doneAt ? { textDecoration: "line-through", color: "var(--muted)" } : undefined}>{a.title}</td>
                      <td className="small">{a.ownerId ? email(a.ownerId) : "–"}</td>
                      <td className="small muted">{a.dueOn ? formatDay(a.dueOn, locale) : ""}</td>
                      <td style={{ textAlign: "right" }}>
                        {editor && (
                          <form action={deleteActionItem}>
                            <input type="hidden" name="id" value={a.id} />
                            <button className="secondary small-btn" type="submit">
                              {t("common.remove")}
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          {editor && (
            <ActionForm action={addActionItem} submitLabel={t("actions.add")} resetOnSuccess>
              <input type="hidden" name="incidentId" value={inc.id} />
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="title">{t("actions.what")}</label>
                  <input id="title" name="title" type="text" required maxLength={300} />
                </div>
                <div className="field">
                  <label htmlFor="ownerId">{t("actions.owner")}</label>
                  <select id="ownerId" name="ownerId">
                    <option value="">–</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="dueOn">{t("actions.due")}</label>
                  <input id="dueOn" name="dueOn" type="date" />
                </div>
              </div>
            </ActionForm>
          )}
        </>
      )}
    </>
  );
}
