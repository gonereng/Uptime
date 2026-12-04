import { saveMaintenance } from "@/app/actions/maintenance";
import { ActionForm } from "@/components/ActionForm";
import { MaintenanceFields } from "@/components/MaintenanceFields";
import { requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { APP_TIMEZONE, toLocalInput } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

export default async function NewMaintenance() {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  const monitors = await sql<{ id: number; name: string }[]>`select id, name from monitors where org_id = ${ctx.org.id} order by name`;
  const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 3_600_000);
  return (
    <>
      <h1>{t("mw.new")}</h1>
      <ActionForm action={saveMaintenance} submitLabel={t("common.save")}>
        <MaintenanceFields
          t={t}
          timezone={APP_TIMEZONE}
          monitors={monitors}
          v={{
            title: "",
            description: "",
            startsAt: toLocalInput(start),
            endsAt: toLocalInput(new Date(start.getTime() + 3_600_000)),
            recurrence: "none",
            showOnStatusPages: true,
            monitorIds: [],
          }}
        />
      </ActionForm>
    </>
  );
}
