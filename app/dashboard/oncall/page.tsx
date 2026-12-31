import Link from "next/link";
import { saveMyChannels } from "@/app/actions/oncall";
import { ActionForm } from "@/components/ActionForm";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { loadSchedules, onCallAt, upcomingShifts } from "@/lib/oncall";
import { orgChannels, orgMembers } from "./data";

export default async function OncallPage() {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  if (!ctx.limits.enterprise) {
    return (
      <>
        <h1>{t("nav.oncall")}</h1>
        <EnterpriseUpsell t={t} />
      </>
    );
  }
  const editor = can(ctx, "editor");
  const [schedules, members, channels] = await Promise.all([loadSchedules(ctx.org.id), orgMembers(ctx.org.id), orgChannels(ctx.org.id)]);
  const email = (id: number | null) => members.find((m) => m.id === id)?.email ?? "–";
  const policies = await sql<{ id: number; name: string; levels: number; monitors: number; repeatCount: number }[]>`
    select p.id, p.name, p.repeat_count,
      (select count(*)::int from escalation_levels l where l.policy_id = p.id) as levels,
      (select count(*)::int from monitors m where m.escalation_policy_id = p.id) as monitors
    from escalation_policies p where p.org_id = ${ctx.org.id} order by p.name`;
  const mine = await sql<{ channelId: number }[]>`
    select channel_id from member_notify_channels mnc join alert_channels c on c.id = mnc.channel_id
    where mnc.user_id = ${ctx.user.id} and c.org_id = ${ctx.org.id}`;

  return (
    <>
      <div className="row between">
        <h1>{t("nav.oncall")}</h1>
        {editor && (
          <Link className="button" href="/dashboard/oncall/schedules/new">
            {t("oncall.newSchedule")}
          </Link>
        )}
      </div>
      <p className="muted">{t("oncall.intro")}</p>

      {schedules.length === 0 ? (
        <div className="card empty">{t("oncall.empty")}</div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <Table>
            <thead>
              <tr>
                <th>{t("oncall.schedule")}</th>
                <th>{t("oncall.now")}</th>
                <th>{t("oncall.next")}</th>
              </tr>
            </thead>
            <tbody>
              {schedules.map((s) => {
                const now = onCallAt(s);
                const next = upcomingShifts(s, 2)[1];
                return (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/dashboard/oncall/schedules/${s.id}`}>{s.name}</Link>
                      <div className="muted small">{t(s.rotation === "daily" ? "oncall.daily" : "oncall.weekly")}</div>
                    </td>
                    <td>
                      <span className="oncall-now">{email(now.userId)}</span>{" "}
                      {now.overrideId && <span className="tag">{t("oncall.override")}</span>}
                    </td>
                    <td className="small">
                      {email(next.userId)}
                      <div className="muted">{t("oncall.from", { date: formatDate(next.start, locale) })}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}

      <div className="row between" style={{ marginTop: 24 }}>
        <h2>{t("escalation.title")}</h2>
        {editor && (
          <Link className="button secondary" href="/dashboard/oncall/policies/new">
            {t("escalation.new")}
          </Link>
        )}
      </div>
      <p className="muted small">{t("escalation.intro")}</p>
      {policies.length === 0 ? (
        <div className="card empty">{t("escalation.empty")}</div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <Table>
            <thead>
              <tr>
                <th>{t("common.name")}</th>
                <th>{t("escalation.levels")}</th>
                <th>{t("nav.monitors")}</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/dashboard/oncall/policies/${p.id}`}>{p.name}</Link>
                  </td>
                  <td>
                    {p.levels}
                    {p.repeatCount > 0 && <span className="muted small"> · {t("escalation.repeatN", { n: p.repeatCount })}</span>}
                  </td>
                  <td>{p.monitors}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      <h2>{t("oncall.myChannels")}</h2>
      <ActionForm action={saveMyChannels} submitLabel={t("common.save")}>
        <p className="muted small">{t("oncall.myChannelsHint", { email: ctx.user.email })}</p>
        {channels.length === 0 && <p className="muted small">{t("oncall.noChannels")}</p>}
        {channels.map((c) => (
          <label className="checkbox" key={c.id}>
            <input type="checkbox" name="channelIds" value={c.id} defaultChecked={mine.some((m) => m.channelId === c.id)} /> {c.name}
          </label>
        ))}
      </ActionForm>
    </>
  );
}
