import Link from "next/link";
import { notFound } from "next/navigation";
import { deletePolicy, savePolicy } from "@/app/actions/oncall";
import { ActionForm } from "@/components/ActionForm";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { PolicyFields, type LevelValues } from "@/components/OncallFields";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { orgChannels, orgMembers, orgSchedules } from "../../data";

export default async function PolicyPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const { t } = await getT();
  if (!ctx.limits.enterprise) return <EnterpriseUpsell t={t} />;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [p] = await sql<{ id: number; name: string; repeatCount: number }[]>`
    select id, name, repeat_count from escalation_policies where id = ${id} and org_id = ${ctx.org.id}`;
  if (!p) notFound();
  const levels = await sql<LevelValues[]>`
    select delay_min, user_ids, schedule_ids, channel_ids from escalation_levels where policy_id = ${id} order by position`;
  const monitors = await sql<{ id: number; name: string }[]>`
    select id, name from monitors where escalation_policy_id = ${id} order by name`;
  const [members, schedules, channels] = await Promise.all([orgMembers(ctx.org.id), orgSchedules(ctx.org.id), orgChannels(ctx.org.id)]);
  const editor = can(ctx, "editor");
  return (
    <>
      <p className="small">
        <Link href="/dashboard/oncall">← {t("nav.oncall")}</Link>
      </p>
      <h1>{p.name}</h1>
      <div className="card small">
        {t("escalation.usedBy")}:{" "}
        {monitors.length === 0
          ? t("escalation.notUsed")
          : monitors.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ", "}
                <Link href={`/dashboard/monitors/${m.id}`}>{m.name}</Link>
              </span>
            ))}
      </div>
      {editor ? (
        <>
          <h2>{t("common.edit")}</h2>
          <ActionForm action={savePolicy} submitLabel={t("common.save")}>
            <PolicyFields t={t} members={members} schedules={schedules} channels={channels} v={{ ...p, levels }} />
          </ActionForm>
          <form action={deletePolicy} style={{ marginTop: 16 }}>
            <input type="hidden" name="id" value={p.id} />
            <button className="danger" type="submit">
              {t("common.delete")}
            </button>
          </form>
        </>
      ) : (
        <div className="card">
          {levels.map((l, i) => (
            <p key={i}>
              {t("escalation.level", { n: i + 1 })}:{" "}
              {[
                ...l.scheduleIds.map((s) => schedules.find((x) => x.id === s)?.name),
                ...l.userIds.map((u) => members.find((x) => x.id === u)?.email),
                ...l.channelIds.map((c) => channels.find((x) => x.id === c)?.name),
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          ))}
        </div>
      )}
    </>
  );
}
