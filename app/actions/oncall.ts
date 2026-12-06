"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { getCtx, getUser, requireRole, type Ctx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { acknowledgeIncident } from "@/lib/escalation";
import { MAX_LEVELS } from "@/lib/oncall";
import { PlanError } from "@/lib/plans";
import { fromLocalInput } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { guarded } from "./guard";
import type { FormState } from "./types";

const ids = (fd: FormData, name: string) => [...new Set(fd.getAll(name).map(Number).filter(Number.isInteger))];

async function requireEnterprise(min: "editor" | "admin" = "editor"): Promise<Ctx> {
  const ctx = await requireRole(min);
  if (!ctx.limits.enterprise) throw new PlanError();
  return ctx;
}

/** Keeps only ids of users who are members of the org. */
async function memberIds(orgId: number, userIds: number[]) {
  if (userIds.length === 0) return [];
  const rows = await sql<{ userId: number }[]>`select user_id from memberships where org_id = ${orgId} and user_id in ${sql(userIds)}`;
  const ok = new Set(rows.map((r) => r.userId));
  return userIds.filter((u) => ok.has(u));
}

export async function saveSchedule(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireEnterprise();
    const { t } = await getT();
    const id = formData.get("id") ? Number(formData.get("id")) : null;
    const name = String(formData.get("name") ?? "").trim();
    const rotation = formData.get("rotation") === "daily" ? "daily" : "weekly";
    const handoffTime = String(formData.get("handoffTime") ?? "09:00");
    const handoffWeekday = Number(formData.get("handoffWeekday") ?? 1);
    const startsOn = String(formData.get("startsOn") ?? "");
    if (!name || name.length > 100) return { error: t("err.nameRequired") };
    if (!/^\d{2}:\d{2}$/.test(handoffTime) || !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !(handoffWeekday >= 1 && handoffWeekday <= 7)) {
      return { error: t("err.fieldRequired") };
    }
    // rotation order: members with a position number, sorted by it
    const order = (
      await Promise.all(
        [...formData.entries()]
          .filter(([k, v]) => k.startsWith("pos_") && String(v).trim() !== "")
          .map(async ([k, v]) => ({ userId: Number(k.slice(4)), pos: Number(v) })),
      )
    )
      .filter((x) => Number.isFinite(x.pos))
      .sort((a, b) => a.pos - b.pos);
    const participants = await memberIds(ctx.org.id, order.map((o) => o.userId));
    if (participants.length === 0) return { error: t("oncall.needParticipants") };

    const scheduleId = await sql.begin(async (tx) => {
      let sid = id;
      if (sid === null) {
        const [row] = await tx<{ id: number }[]>`
          insert into oncall_schedules (org_id, name, rotation, handoff_time, handoff_weekday, starts_on)
          values (${ctx.org.id}, ${name}, ${rotation}, ${handoffTime}, ${handoffWeekday}, ${startsOn}) returning id`;
        sid = row.id;
      } else {
        const rows = await tx`
          update oncall_schedules set name = ${name}, rotation = ${rotation}, handoff_time = ${handoffTime},
            handoff_weekday = ${handoffWeekday}, starts_on = ${startsOn}
          where id = ${sid} and org_id = ${ctx.org.id} returning id`;
        if (!rows.length) return null;
      }
      await tx`delete from oncall_participants where schedule_id = ${sid}`;
      for (const [position, userId] of participants.entries()) {
        await tx`insert into oncall_participants (schedule_id, user_id, position) values (${sid}, ${userId}, ${position})`;
      }
      return sid;
    });
    if (scheduleId === null) return { error: t("err.notFound") };
    await audit(ctx, id ? "oncall.schedule_updated" : "oncall.schedule_created", { id: scheduleId, name });
    revalidatePath("/dashboard/oncall");
    if (id === null) redirect(`/dashboard/oncall/schedules/${scheduleId}`);
    return { ok: t("common.saved") };
  });
}

export async function deleteSchedule(formData: FormData) {
  const ctx = await requireRole("editor");
  const [s] = await sql<{ name: string }[]>`
    delete from oncall_schedules where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning name`;
  if (s) {
    // remove the schedule from escalation levels
    await sql`update escalation_levels set schedule_ids = array_remove(schedule_ids, ${Number(formData.get("id"))})
              where policy_id in (select id from escalation_policies where org_id = ${ctx.org.id})`;
    await audit(ctx, "oncall.schedule_deleted", { name: s.name });
  }
  redirect("/dashboard/oncall");
}

export async function addOverride(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireEnterprise();
    const { t } = await getT();
    const scheduleId = Number(formData.get("scheduleId"));
    const [userId] = await memberIds(ctx.org.id, [Number(formData.get("userId"))]);
    const startsAt = fromLocalInput(String(formData.get("startsAt") ?? ""));
    const endsAt = fromLocalInput(String(formData.get("endsAt") ?? ""));
    if (!userId || !startsAt || !endsAt || endsAt <= startsAt) return { error: t("oncall.invalidTime") };
    const rows = await sql`
      insert into oncall_overrides (schedule_id, user_id, starts_at, ends_at, created_by)
      select id, ${userId}, ${startsAt}, ${endsAt}, ${ctx.user.id} from oncall_schedules where id = ${scheduleId} and org_id = ${ctx.org.id}
      returning id`;
    if (!rows.length) return { error: t("err.notFound") };
    await audit(ctx, "oncall.override_added", { scheduleId, userId });
    revalidatePath(`/dashboard/oncall/schedules/${scheduleId}`);
    return { ok: t("common.saved") };
  });
}

export async function deleteOverride(formData: FormData) {
  const ctx = await requireRole("editor");
  await sql`delete from oncall_overrides o using oncall_schedules s
            where o.id = ${Number(formData.get("id"))} and s.id = o.schedule_id and s.org_id = ${ctx.org.id}`;
  revalidatePath(`/dashboard/oncall/schedules/${Number(formData.get("scheduleId"))}`);
}

export async function savePolicy(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireEnterprise();
    const { t } = await getT();
    const id = formData.get("id") ? Number(formData.get("id")) : null;
    const name = String(formData.get("name") ?? "").trim();
    const repeatCount = Math.min(5, Math.max(0, Number(formData.get("repeatCount") ?? 0) || 0));
    if (!name || name.length > 100) return { error: t("err.nameRequired") };

    const [schedules, channels] = await Promise.all([
      sql<{ id: number }[]>`select id from oncall_schedules where org_id = ${ctx.org.id}`,
      sql<{ id: number }[]>`select id from alert_channels where org_id = ${ctx.org.id}`,
    ]);
    const okS = new Set(schedules.map((s) => s.id));
    const okC = new Set(channels.map((c) => c.id));
    const levels: { delayMin: number; userIds: number[]; scheduleIds: number[]; channelIds: number[] }[] = [];
    for (let i = 0; i < MAX_LEVELS; i++) {
      const userIds = await memberIds(ctx.org.id, ids(formData, `l${i}_users`));
      const scheduleIds = ids(formData, `l${i}_schedules`).filter((s) => okS.has(s));
      const channelIds = ids(formData, `l${i}_channels`).filter((c) => okC.has(c));
      if (!userIds.length && !scheduleIds.length && !channelIds.length) continue;
      const delayMin = Math.min(1440, Math.max(1, Number(formData.get(`l${i}_delay`) ?? 15) || 15));
      levels.push({ delayMin, userIds, scheduleIds, channelIds });
    }
    if (levels.length === 0) return { error: t("escalation.needLevel") };

    const policyId = await sql.begin(async (tx) => {
      let pid = id;
      if (pid === null) {
        const [row] = await tx<{ id: number }[]>`
          insert into escalation_policies (org_id, name, repeat_count) values (${ctx.org.id}, ${name}, ${repeatCount}) returning id`;
        pid = row.id;
      } else {
        const rows = await tx`update escalation_policies set name = ${name}, repeat_count = ${repeatCount}
                              where id = ${pid} and org_id = ${ctx.org.id} returning id`;
        if (!rows.length) return null;
      }
      await tx`delete from escalation_levels where policy_id = ${pid}`;
      for (const [position, l] of levels.entries()) {
        await tx`insert into escalation_levels (policy_id, position, delay_min, user_ids, schedule_ids, channel_ids)
                 values (${pid}, ${position}, ${l.delayMin}, ${l.userIds}, ${l.scheduleIds}, ${l.channelIds})`;
      }
      return pid;
    });
    if (policyId === null) return { error: t("err.notFound") };
    await audit(ctx, id ? "escalation.policy_updated" : "escalation.policy_created", { id: policyId, name });
    revalidatePath("/dashboard/oncall");
    if (id === null) redirect(`/dashboard/oncall/policies/${policyId}`);
    return { ok: t("common.saved") };
  });
}

export async function deletePolicy(formData: FormData) {
  const ctx = await requireRole("editor");
  const [p] = await sql<{ name: string }[]>`
    delete from escalation_policies where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning name`;
  if (p) await audit(ctx, "escalation.policy_deleted", { name: p.name });
  redirect("/dashboard/oncall");
}

/** Each member picks the channels they want to be paged on, besides their email. */
export async function saveMyChannels(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getCtx();
  const { t } = await getT();
  const chosen = ids(formData, "channelIds");
  await sql.begin(async (tx) => {
    await tx`delete from member_notify_channels where user_id = ${ctx.user.id}
             and channel_id in (select id from alert_channels where org_id = ${ctx.org.id})`;
    if (chosen.length) {
      await tx`insert into member_notify_channels (user_id, channel_id)
               select ${ctx.user.id}, id from alert_channels where org_id = ${ctx.org.id} and id in ${tx(chosen)}`;
    }
  });
  return { ok: t("common.saved") };
}

/** Acknowledge from the dashboard. */
export async function acknowledgeFromDashboard(formData: FormData) {
  const ctx = await requireRole("editor");
  const incidentId = Number(formData.get("incidentId"));
  const [inc] = await sql<{ monitorId: number }[]>`
    select i.monitor_id from incidents i join monitors m on m.id = i.monitor_id where i.id = ${incidentId} and m.org_id = ${ctx.org.id}`;
  if (inc) {
    await acknowledgeIncident(incidentId, ctx.user.id, "web");
    await audit(ctx, "incident.acknowledged", { id: incidentId });
  }
  revalidatePath("/dashboard", "layout");
}

/** Acknowledge with the link from an alert; works without logging in, the token is the proof. */
export async function acknowledgeByToken(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const [inc] = await sql<{ id: number; orgId: number }[]>`
    select i.id, m.org_id from incidents i join monitors m on m.id = i.monitor_id where i.ack_token = ${token}`;
  if (inc) {
    const user = await getUser();
    const [member] = user ? await sql`select 1 from memberships where user_id = ${user.id} and org_id = ${inc.orgId}` : [];
    await acknowledgeIncident(inc.id, member ? user!.id : null, "link");
  }
  redirect(`/ack/${encodeURIComponent(token)}`);
}
