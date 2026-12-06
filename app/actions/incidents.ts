"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { logIncidentEvent } from "@/lib/escalation";
import { getT } from "@/lib/i18n/server";
import { markUp } from "@/lib/incidents";
import { PlanError } from "@/lib/plans";
import { SEVERITIES, type Monitor } from "@/lib/types";
import { guarded } from "./guard";
import type { FormState } from "./types";

async function incidentInOrg(incidentId: number, orgId: number) {
  const [row] = await sql<{ id: number; monitorId: number; severity: string; assigneeId: number | null }[]>`
    select i.id, i.monitor_id, i.severity, i.assignee_id from incidents i join monitors m on m.id = i.monitor_id
    where i.id = ${incidentId} and m.org_id = ${orgId}`;
  return row;
}
const pathOf = (inc: { id: number; monitorId: number }) => `/dashboard/monitors/${inc.monitorId}/incidents/${inc.id}`;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim().slice(0, 10_000) || null;

/** Severity and assignee. */
export async function saveResponse(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const inc = await incidentInOrg(Number(formData.get("incidentId")), ctx.org.id);
    if (!inc) return { error: t("err.notFound") };
    const severity = String(formData.get("severity"));
    if (!(SEVERITIES as readonly string[]).includes(severity)) return { error: t("err.fieldRequired") };
    const assigneeRaw = Number(formData.get("assigneeId")) || null;
    const [member] = assigneeRaw ? await sql`select 1 from memberships where org_id = ${ctx.org.id} and user_id = ${assigneeRaw}` : [];
    const assigneeId = member ? assigneeRaw : null;
    await sql`update incidents set severity = ${severity}, assignee_id = ${assigneeId} where id = ${inc.id}`;
    if (severity !== inc.severity) await logIncidentEvent(inc.id, "severity", ctx.user.id, { from: inc.severity, to: severity });
    if (assigneeId !== inc.assigneeId) await logIncidentEvent(inc.id, "assigned", ctx.user.id, { assigneeId });
    revalidatePath(pathOf(inc));
    return { ok: t("common.saved") };
  });
}

export async function savePostmortem(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const inc = await incidentInOrg(Number(formData.get("incidentId")), ctx.org.id);
    if (!inc) return { error: t("err.notFound") };
    await sql`
      update incidents set summary = ${text(formData, "summary")}, impact = ${text(formData, "impact")},
        root_cause = ${text(formData, "rootCause")}, resolution = ${text(formData, "resolution")}, lessons = ${text(formData, "lessons")}
      where id = ${inc.id}`;
    await logIncidentEvent(inc.id, "postmortem", ctx.user.id);
    await audit(ctx, "incident.postmortem", { incident: inc.id });
    revalidatePath(pathOf(inc));
    return { ok: t("common.saved") };
  });
}

export async function addActionItem(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    if (!ctx.limits.enterprise) throw new PlanError();
    const { t } = await getT();
    const inc = await incidentInOrg(Number(formData.get("incidentId")), ctx.org.id);
    if (!inc) return { error: t("err.notFound") };
    const title = String(formData.get("title") ?? "").trim();
    if (!title || title.length > 300) return { error: t("err.fieldRequired") };
    const ownerRaw = Number(formData.get("ownerId")) || null;
    const [member] = ownerRaw ? await sql`select 1 from memberships where org_id = ${ctx.org.id} and user_id = ${ownerRaw}` : [];
    const due = String(formData.get("dueOn") ?? "");
    await sql`insert into action_items (incident_id, title, owner_id, due_on)
              values (${inc.id}, ${title}, ${member ? ownerRaw : null}, ${/^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null})`;
    revalidatePath(pathOf(inc));
    return { ok: t("common.saved") };
  });
}

export async function toggleActionItem(formData: FormData) {
  const ctx = await requireRole("editor");
  const [row] = await sql<{ incidentId: number; monitorId: number }[]>`
    update action_items a set done_at = case when a.done_at is null then now() else null end
    from incidents i join monitors m on m.id = i.monitor_id
    where a.id = ${Number(formData.get("id"))} and i.id = a.incident_id and m.org_id = ${ctx.org.id}
    returning a.incident_id, i.monitor_id`;
  if (row) revalidatePath(pathOf({ id: row.incidentId, monitorId: row.monitorId }));
}

export async function deleteActionItem(formData: FormData) {
  const ctx = await requireRole("editor");
  const [row] = await sql<{ incidentId: number; monitorId: number }[]>`
    delete from action_items a using incidents i, monitors m
    where a.id = ${Number(formData.get("id"))} and i.id = a.incident_id and m.id = i.monitor_id and m.org_id = ${ctx.org.id}
    returning a.incident_id, i.monitor_id`;
  if (row) revalidatePath(pathOf({ id: row.incidentId, monitorId: row.monitorId }));
}

/** Monitors that check themselves resolve on their own; incidents from external sources can be resolved by hand. */
export async function resolveExternal(formData: FormData) {
  const ctx = await requireRole("editor");
  const inc = await incidentInOrg(Number(formData.get("incidentId")), ctx.org.id);
  if (!inc) return;
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${inc.monitorId} and type = 'external'`;
  if (m) {
    await markUp(m);
    await logIncidentEvent(inc.id, "resolved_manually", ctx.user.id);
    await audit(ctx, "incident.resolved", { incident: inc.id });
  }
  revalidatePath(pathOf(inc));
}
