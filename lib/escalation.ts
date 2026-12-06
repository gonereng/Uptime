import { randomBytes } from "node:crypto";
import { sql } from "./db";
import { translator, type Locale } from "./i18n";
import { appUrl, sendToChannel, type AlertEvent } from "./notify";
import { onCallUsers } from "./oncall";
import { plansWith } from "./plans";
import type { AlertChannel } from "./types";

export const ackUrl = (token: string) => `${appUrl()}/ack/${token}`;

export async function logIncidentEvent(incidentId: number, kind: string, userId: number | null = null, details: Record<string, unknown> = {}) {
  await sql`insert into incident_events (incident_id, kind, user_id, details) values (${incidentId}, ${kind}, ${userId}, ${sql.json(details as never)})`;
}

type IncidentRow = {
  id: number;
  monitorId: number;
  monitorName: string;
  target: string;
  cause: string | null;
  orgId: number;
  language: Locale;
  policyId: number | null;
  ackToken: string | null;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
  escalationLevel: number | null;
  escalationRound: number;
  enterprise: boolean;
};

async function loadIncident(incidentId: number): Promise<IncidentRow | undefined> {
  const [row] = await sql<IncidentRow[]>`
    select i.id, i.monitor_id, m.name as monitor_name, coalesce(m.url, m.hostname, '') as target, i.cause,
      m.org_id, o.language, m.escalation_policy_id as policy_id, i.ack_token, i.acknowledged_at, i.resolved_at,
      i.escalation_level, i.escalation_round, o.effective_plan = any(${plansWith("enterprise")}::text[]) as enterprise
    from incidents i join monitors m on m.id = i.monitor_id join orgs o on o.id = m.org_id
    where i.id = ${incidentId}`;
  return row;
}

/** Called when an incident opens: gives it an acknowledge link and starts its escalation policy. */
export async function startIncidentResponse(incidentId: number): Promise<string> {
  const token = randomBytes(18).toString("base64url");
  await sql`update incidents set ack_token = ${token} where id = ${incidentId}`;
  await logIncidentEvent(incidentId, "triggered");
  const inc = await loadIncident(incidentId);
  if (inc?.policyId && inc.enterprise) {
    await sql`update incidents set escalation_level = -1, escalation_round = 0 where id = ${incidentId}`;
    await escalate(incidentId).catch((err) => console.error("[escalation]", err));
  }
  return token;
}

type Level = { position: number; delayMin: number; userIds: number[]; scheduleIds: number[]; channelIds: number[] };

/** Pages the next level of the incident's policy and schedules the one after it. */
export async function escalate(incidentId: number) {
  const inc = await loadIncident(incidentId);
  const stop = () => sql`update incidents set next_escalation_at = null where id = ${incidentId}`;
  if (!inc || !inc.policyId || !inc.enterprise || inc.acknowledgedAt || inc.resolvedAt) return stop();
  const [policy] = await sql<{ repeatCount: number }[]>`select repeat_count from escalation_policies where id = ${inc.policyId}`;
  const levels = await sql<Level[]>`
    select position, delay_min, user_ids, schedule_ids, channel_ids from escalation_levels
    where policy_id = ${inc.policyId} order by position`;
  if (!policy || levels.length === 0) return stop();

  let level = (inc.escalationLevel ?? -1) + 1;
  let round = inc.escalationRound;
  if (level >= levels.length) {
    if (round >= policy.repeatCount) return stop();
    level = 0;
    round += 1;
  }
  const lv = levels[level];
  const isLast = level === levels.length - 1 && round >= policy.repeatCount;
  await sql`
    update incidents set escalation_level = ${level}, escalation_round = ${round},
      next_escalation_at = ${isLast ? null : new Date(Date.now() + Math.max(1, lv.delayMin) * 60_000)}
    where id = ${incidentId}`;

  const userIds = [...new Set([...lv.userIds, ...(await onCallUsers(inc.orgId, lv.scheduleIds))])];
  const t = translator(inc.language);
  const event: AlertEvent = {
    kind: "down",
    monitorId: inc.monitorId,
    monitorName: inc.monitorName,
    target: inc.target,
    reason: inc.cause,
    at: new Date(),
    ackUrl: inc.ackToken ? ackUrl(inc.ackToken) : undefined,
    note: t("escalation.levelNote", { level: level + 1, round: round + 1 }),
  };
  const paged = await notifyUsers(inc.orgId, userIds, event, inc.language);
  const channels = lv.channelIds.length
    ? await sql<AlertChannel[]>`select * from alert_channels where org_id = ${inc.orgId} and id in ${sql(lv.channelIds)}`
    : [];
  await Promise.allSettled(channels.map((c) => sendToChannel(c, event, inc.language)));
  await logIncidentEvent(incidentId, "notified", null, {
    level: level + 1,
    round: round + 1,
    userIds: paged.map((u) => u.id),
    users: paged.map((u) => u.email),
    channels: channels.map((c) => c.name),
  });
}

/** Sends to each user's email and the channels they chose for personal pages. */
async function notifyUsers(orgId: number, userIds: number[], e: AlertEvent, locale: Locale) {
  if (userIds.length === 0) return [];
  // only current members of the org
  const users = await sql<{ id: number; email: string }[]>`
    select u.id, u.email from users u join memberships m on m.user_id = u.id and m.org_id = ${orgId}
    where u.id in ${sql(userIds)}`;
  const personal = await sql<(AlertChannel & { userId: number })[]>`
    select c.*, mnc.user_id from member_notify_channels mnc join alert_channels c on c.id = mnc.channel_id
    where c.org_id = ${orgId} and mnc.user_id in ${sql(users.map((u) => u.id).concat(-1))}`;
  const sends = users.flatMap((u) => [
    sendToChannel({ type: "email", config: { email: u.email } }, e, locale),
    ...personal.filter((c) => c.userId === u.id).map((c) => sendToChannel(c, e, locale)),
  ]);
  const results = await Promise.allSettled(sends);
  results.forEach((r) => r.status === "rejected" && console.error("[escalation] page failed:", r.reason));
  return users;
}

/** On recovery: tell everyone who was paged, and stop escalating. */
export async function finishIncidentResponse(incidentId: number, e: AlertEvent) {
  await sql`update incidents set next_escalation_at = null where id = ${incidentId}`;
  await logIncidentEvent(incidentId, "resolved");
  const inc = await loadIncident(incidentId);
  if (!inc) return;
  const [{ ids }] = await sql<{ ids: number[] | null }[]>`
    select array_agg(distinct (x)::int) as ids from incident_events ev, jsonb_array_elements_text(ev.details->'userIds') x
    where ev.incident_id = ${incidentId} and ev.kind = 'notified'`;
  if (ids?.length) await notifyUsers(inc.orgId, ids, e, inc.language);
}

/** Stops escalation. Returns false if it was already acknowledged or resolved. */
export async function acknowledgeIncident(incidentId: number, userId: number | null, via: "web" | "link" | "api") {
  const rows = await sql`
    update incidents set acknowledged_at = now(), acknowledged_by = ${userId}, next_escalation_at = null
    where id = ${incidentId} and acknowledged_at is null and resolved_at is null returning id`;
  if (rows.length) await logIncidentEvent(incidentId, "acknowledged", userId, { via });
  return rows.length > 0;
}

/** Worker job: incidents whose next escalation is due. */
export async function processEscalations() {
  const due = await sql<{ id: number }[]>`
    update incidents set next_escalation_at = null
    where id in (select id from incidents where next_escalation_at <= now() and resolved_at is null and acknowledged_at is null
                 for update skip locked)
    returning id`;
  for (const d of due) await escalate(d.id).catch((err) => console.error(`[escalation] incident ${d.id}:`, err));
  return due.length;
}
