"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { notifySubscribers } from "@/lib/statuspages";
import { guarded } from "./guard";
import type { FormState } from "./types";

const STATUSES = ["investigating", "identified", "monitoring", "resolved"] as const;
type IncidentStatus = (typeof STATUSES)[number];
const IMPACTS = ["minor", "major", "critical"] as const;

async function notify(incidentId: number, title: string, status: IncidentStatus, message: string) {
  const pages = await sql<{ statusPageId: number }[]>`
    select status_page_id from status_incident_pages where incident_id = ${incidentId}`;
  await notifySubscribers(
    pages.map((p) => p.statusPageId),
    (locale, pageTitle) => {
      const t = translator(locale);
      return {
        subject: t("sub.email.incidentSubject", { title: pageTitle, incident: title, status: t(`incident.status.${status}`) }),
        body: `${title}\n${t(`incident.status.${status}`)}: ${message}`,
      };
    },
  );
}

export async function createStatusIncident(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const title = String(formData.get("title") ?? "").trim();
    const message = String(formData.get("message") ?? "").trim();
    const status = String(formData.get("status")) as IncidentStatus;
    const impact = String(formData.get("impact"));
    const pageIds = formData.getAll("pageIds").map(Number);
    if (!title || title.length > 200 || !message || message.length > 5000) return { error: t("err.fieldRequired") };
    if (!STATUSES.includes(status) || !(IMPACTS as readonly string[]).includes(impact)) return { error: t("err.fieldRequired") };
    const id = await sql.begin(async (tx) => {
      const [row] = await tx<{ id: number }[]>`
        insert into status_incidents (org_id, title, impact, status, created_by, resolved_at)
        values (${ctx.org.id}, ${title}, ${impact}, ${status}, ${ctx.user.id}, ${status === "resolved" ? new Date() : null})
        returning id`;
      await tx`insert into status_incident_updates (incident_id, status, message, created_by)
               values (${row.id}, ${status}, ${message}, ${ctx.user.id})`;
      if (pageIds.length) {
        await tx`insert into status_incident_pages (incident_id, status_page_id)
                 select ${row.id}, id from status_pages where org_id = ${ctx.org.id} and id in ${tx(pageIds)}`;
      }
      return row.id;
    });
    if (formData.get("notify") === "on") await notify(id, title, status, message);
    await audit(ctx, "status_incident.created", { id, title });
    redirect(`/dashboard/incidents/${id}`);
  });
}

export async function addStatusIncidentUpdate(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const id = Number(formData.get("id"));
    const message = String(formData.get("message") ?? "").trim();
    const status = String(formData.get("status")) as IncidentStatus;
    if (!message || message.length > 5000 || !STATUSES.includes(status)) return { error: t("err.fieldRequired") };
    const [inc] = await sql<{ title: string }[]>`
      update status_incidents set status = ${status},
        resolved_at = case when ${status} = 'resolved' then coalesce(resolved_at, now()) else null end
      where id = ${id} and org_id = ${ctx.org.id} returning title`;
    if (!inc) return { error: t("err.notFound") };
    await sql`insert into status_incident_updates (incident_id, status, message, created_by)
              values (${id}, ${status}, ${message}, ${ctx.user.id})`;
    if (formData.get("notify") === "on") await notify(id, inc.title, status, message);
    await audit(ctx, "status_incident.updated", { id, status });
    revalidatePath(`/dashboard/incidents/${id}`);
    return { ok: t("common.saved") };
  });
}

export async function deleteStatusIncident(formData: FormData) {
  const ctx = await requireRole("editor");
  const [row] = await sql<{ title: string }[]>`
    delete from status_incidents where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning title`;
  if (row) await audit(ctx, "status_incident.deleted", { title: row.title });
  redirect("/dashboard/incidents");
}
