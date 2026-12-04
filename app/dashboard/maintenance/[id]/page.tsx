import { notFound } from "next/navigation";
import { deleteMaintenance, saveMaintenance } from "@/app/actions/maintenance";
import { ActionForm } from "@/components/ActionForm";
import { MaintenanceFields } from "@/components/MaintenanceFields";
import { requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { APP_TIMEZONE, toLocalInput } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import type { MaintenanceWindow } from "@/lib/maintenance";

export default async function EditMaintenance({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [w] = await sql<MaintenanceWindow[]>`select * from maintenance_windows where id = ${id} and org_id = ${ctx.org.id}`;
  if (!w) notFound();
  const monitors = await sql<{ id: number; name: string }[]>`select id, name from monitors where org_id = ${ctx.org.id} order by name`;
  const selected = await sql<{ monitorId: number }[]>`select monitor_id from maintenance_monitors where window_id = ${id}`;
  return (
    <>
      <div className="row between">
        <h1>{w.title}</h1>
        <form action={deleteMaintenance} className="inline-form">
          <input type="hidden" name="id" value={w.id} />
          <button className="danger" type="submit">
            {t("common.delete")}
          </button>
        </form>
      </div>
      <ActionForm action={saveMaintenance} submitLabel={t("common.save")}>
        <MaintenanceFields
          t={t}
          timezone={APP_TIMEZONE}
          monitors={monitors}
          v={{
            id: w.id,
            title: w.title,
            description: w.description ?? "",
            startsAt: toLocalInput(w.startsAt),
            endsAt: toLocalInput(w.endsAt),
            recurrence: w.recurrence,
            showOnStatusPages: w.showOnStatusPages,
            monitorIds: selected.map((s) => s.monitorId),
          }}
        />
      </ActionForm>
    </>
  );
}
