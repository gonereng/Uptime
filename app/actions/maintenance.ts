"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { notifySubscribers } from "@/lib/statuspages";
import { fromLocalInput } from "@/lib/format";
import { guarded } from "./guard";
import type { FormState } from "./types";

export async function saveMaintenance(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const id = formData.get("id") ? Number(formData.get("id")) : null;
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim() || null;
    const startsAt = fromLocalInput(String(formData.get("startsAt") ?? ""));
    const endsAt = fromLocalInput(String(formData.get("endsAt") ?? ""));
    const recurrence = String(formData.get("recurrence"));
    const monitorIds = formData.getAll("monitorIds").map(Number);
    const show = formData.get("showOnStatusPages") === "on";
    if (!title || title.length > 200) return { error: t("err.nameRequired") };
    if (!startsAt || !endsAt || endsAt <= startsAt) return { error: t("mw.invalidRange") };
    if (!["none", "daily", "weekly"].includes(recurrence)) return { error: t("err.fieldRequired") };
    const durationH = (endsAt.getTime() - startsAt.getTime()) / 3_600_000;
    if ((recurrence === "daily" && durationH >= 24) || (recurrence === "weekly" && durationH >= 168)) {
      return { error: t("mw.tooLong") };
    }
    if (monitorIds.length === 0) return { error: t("mw.noMonitors") };
    const values = { title, description, startsAt, endsAt, recurrence, showOnStatusPages: show };

    const windowId = await sql.begin(async (tx) => {
      let wid: number;
      if (id === null) {
        const [row] = await tx<{ id: number }[]>`
          insert into maintenance_windows ${tx({ ...values, orgId: ctx.org.id, createdBy: ctx.user.id })} returning id`;
        wid = row.id;
      } else {
        const rows = await tx<{ id: number }[]>`
          update maintenance_windows set ${tx(values)} where id = ${id} and org_id = ${ctx.org.id} returning id`;
        if (!rows.length) return null;
        wid = id;
      }
      await tx`delete from maintenance_monitors where window_id = ${wid}`;
      await tx`insert into maintenance_monitors (window_id, monitor_id)
               select ${wid}, id from monitors where org_id = ${ctx.org.id} and id in ${tx(monitorIds)}`;
      return wid;
    });
    if (windowId === null) return { error: t("err.notFound") };
    await audit(ctx, id === null ? "maintenance.created" : "maintenance.updated", { id: windowId, title });

    if (formData.get("notify") === "on" && show) {
      const pages = await sql<{ id: number }[]>`
        select distinct spm.status_page_id as id from status_page_monitors spm
        join status_pages p on p.id = spm.status_page_id
        where p.org_id = ${ctx.org.id} and spm.monitor_id in ${sql(monitorIds)}`;
      await notifySubscribers(
        pages.map((p) => p.id),
        (locale, pageTitle) => {
          const mt = translator(locale);
          return {
            subject: mt("sub.email.maintenanceSubject", { title: pageTitle, maintenance: title }),
            body: mt("sub.email.maintenanceBody", {
              maintenance: title,
              start: formatDate(startsAt, locale),
              end: formatDate(endsAt, locale),
              description: description ?? "",
            }),
          };
        },
      );
    }
    revalidatePath("/dashboard/maintenance");
    redirect("/dashboard/maintenance");
  });
}

export async function deleteMaintenance(formData: FormData) {
  const ctx = await requireRole("editor");
  const [row] = await sql<{ title: string }[]>`
    delete from maintenance_windows where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning title`;
  if (row) await audit(ctx, "maintenance.deleted", { title: row.title });
  revalidatePath("/dashboard/maintenance");
  redirect("/dashboard/maintenance");
}
