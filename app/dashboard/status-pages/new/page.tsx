import { saveStatusPage } from "@/app/actions/status-pages";
import { ActionForm } from "@/components/ActionForm";
import { StatusPageFields } from "@/components/StatusPageFields";
import { requirePageRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { appUrl } from "@/lib/notify";

export default async function NewStatusPage() {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  const monitors = await sql<{ id: number; name: string }[]>`select id, name from monitors where org_id = ${ctx.org.id} order by name`;
  return (
    <>
      <h1>{t("sp.new")}</h1>
      <ActionForm action={saveStatusPage} submitLabel={t("sp.create")}>
        <StatusPageFields
          t={t}
          appHost={new URL(appUrl()).hostname}
          monitors={monitors}
          features={ctx.limits}
          v={{
            title: "",
            slug: "",
            description: "",
            language: ctx.org.language,
            customDomain: "",
            accentColor: "",
            hideBranding: false,
            noindex: false,
            subscribersEnabled: ctx.limits.subscribers,
            notifyOnDowntime: false,
            hasLogo: false,
            monitorIds: monitors.map((m) => m.id),
          }}
        />
      </ActionForm>
    </>
  );
}
