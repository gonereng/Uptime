import { savePolicy } from "@/app/actions/oncall";
import { ActionForm } from "@/components/ActionForm";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { PolicyFields } from "@/components/OncallFields";
import { requirePageRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { orgChannels, orgMembers, orgSchedules } from "../../data";

export default async function NewPolicyPage() {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  if (!ctx.limits.enterprise) return <EnterpriseUpsell t={t} />;
  const [members, schedules, channels] = await Promise.all([orgMembers(ctx.org.id), orgSchedules(ctx.org.id), orgChannels(ctx.org.id)]);
  return (
    <>
      <h1>{t("escalation.new")}</h1>
      <ActionForm action={savePolicy} submitLabel={t("oncall.create")}>
        <PolicyFields t={t} members={members} schedules={schedules} channels={channels} v={{ name: "", repeatCount: 0, levels: [] }} />
      </ActionForm>
    </>
  );
}
