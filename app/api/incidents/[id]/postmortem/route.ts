import { getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, formatDuration } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import type { Incident } from "@/lib/types";

/** Postmortem as Markdown, ready for a wiki, Confluence or a ticket. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const id = Number((await params).id);
  const [inc] = await sql<(Incident & { monitorName: string })[]>`
    select i.*, m.name as monitor_name from incidents i join monitors m on m.id = i.monitor_id
    where i.id = ${id} and m.org_id = ${ctx.org.id}`;
  if (!inc) return new Response("Not found", { status: 404 });
  const items = await sql<{ title: string; email: string | null; dueOn: string | null; doneAt: Date | null }[]>`
    select a.title, u.email, a.due_on::text as due_on, a.done_at from action_items a left join users u on u.id = a.owner_id
    where a.incident_id = ${id} order by a.created_at`;
  const events = await sql<{ kind: string; createdAt: Date; email: string | null; details: Record<string, unknown> }[]>`
    select e.kind, e.created_at, u.email, e.details from incident_events e left join users u on u.id = e.user_id
    where e.incident_id = ${id} order by e.created_at`;
  const section = (title: string, body: string | null) => `## ${title}\n\n${body?.trim() || "–"}\n`;
  const duration = formatDuration(((inc.resolvedAt ?? new Date()).getTime() - inc.startedAt.getTime()) / 1000);
  const md = [
    `# ${t("postmortem.title")}: ${inc.monitorName}`,
    "",
    `- ${t("incident.started")}: ${formatDate(inc.startedAt, locale)}`,
    `- ${t("incident.resolvedAt")}: ${inc.resolvedAt ? formatDate(inc.resolvedAt, locale) : t("incident.ongoing")}`,
    `- ${t("incident.duration")}: ${duration}`,
    `- ${t("incident.severity")}: ${t(`severity.${inc.severity}`)}`,
    `- ${t("incident.cause")}: ${inc.cause ?? "–"}`,
    "",
    section(t("postmortem.summary"), inc.summary),
    section(t("postmortem.impact"), inc.impact),
    section(t("postmortem.rootCause"), inc.rootCause),
    section(t("postmortem.resolution"), inc.resolution),
    section(t("postmortem.lessons"), inc.lessons),
    `## ${t("actions.title")}\n`,
    ...(items.length
      ? items.map((a) => `- [${a.doneAt ? "x" : " "}] ${a.title}${a.email ? ` (${a.email})` : ""}${a.dueOn ? `, ${a.dueOn}` : ""}`)
      : ["–"]),
    "",
    `## ${t("timeline.title")}\n`,
    `- ${formatDate(inc.startedAt, locale)}: ${t("timeline.started", { cause: inc.cause ?? "?" })}`,
    ...events
      .filter((e) => !["triggered", "resolved"].includes(e.kind))
      .map((e) => `- ${formatDate(e.createdAt, locale)}: ${e.kind}${e.email ? ` (${e.email})` : ""}`),
    ...(inc.resolvedAt ? [`- ${formatDate(inc.resolvedAt, locale)}: ${t("timeline.resolved")}`] : []),
    "",
  ].join("\n");
  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="postmortem-${id}.md"`,
    },
  });
}
