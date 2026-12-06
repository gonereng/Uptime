import { saveSchedule } from "@/app/actions/oncall";
import { ActionForm } from "@/components/ActionForm";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { ScheduleFields } from "@/components/OncallFields";
import { requirePageRole } from "@/lib/auth";
import { toLocalInput } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { orgMembers } from "../../data";

export default async function NewSchedulePage() {
  const ctx = await requirePageRole("editor");
  const { t, locale } = await getT();
  if (!ctx.limits.enterprise) return <EnterpriseUpsell t={t} />;
  const members = await orgMembers(ctx.org.id);
  return (
    <>
      <h1>{t("oncall.newSchedule")}</h1>
      <ActionForm action={saveSchedule} submitLabel={t("oncall.create")}>
        <ScheduleFields
          t={t}
          locale={locale}
          members={members}
          v={{ name: "", rotation: "weekly", handoffTime: "09:00", handoffWeekday: 1, startsOn: toLocalInput(new Date()).slice(0, 10), participants: [] }}
        />
      </ActionForm>
    </>
  );
}
