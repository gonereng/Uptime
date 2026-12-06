import { sql } from "./db";
import { APP_TIMEZONE } from "./format";

export const REPORT_PERIODS = [7, 30, 90, 365] as const;
export const reportDays = (v: unknown) => (REPORT_PERIODS as readonly number[]).includes(Number(v)) ? Number(v) : 30;

export type MonitorReport = {
  id: number;
  name: string;
  incidents: number;
  downtimeSec: number;
  mttaSec: number | null;
  mttrSec: number | null;
  uptime: number | null;
};

/**
 * Incident response metrics for the last `days` days.
 * MTTA: started → acknowledged (acknowledged incidents only). MTTR: started → resolved (resolved incidents only).
 * Downtime is clipped to the period.
 */
export async function incidentReport(orgId: number, days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const monitors = await sql<(MonitorReport & { createdAt: Date })[]>`
    select m.id, m.name, m.created_at,
      count(i.id)::int as incidents,
      coalesce(sum(extract(epoch from (coalesce(i.resolved_at, now()) - greatest(i.started_at, ${since}::timestamptz)))) filter (where i.id is not null), 0)::float8 as downtime_sec,
      avg(extract(epoch from (i.acknowledged_at - i.started_at))) filter (where i.acknowledged_at is not null)::float8 as mtta_sec,
      avg(extract(epoch from (i.resolved_at - i.started_at))) filter (where i.resolved_at is not null)::float8 as mttr_sec
    from monitors m
    left join incidents i on i.monitor_id = m.id and coalesce(i.resolved_at, now()) > ${since}
    where m.org_id = ${orgId}
    group by m.id order by downtime_sec desc, m.name`;
  const now = Date.now();
  for (const m of monitors) {
    const from = Math.max(since.getTime(), m.createdAt.getTime());
    const total = (now - from) / 1000;
    m.uptime = total > 0 ? Math.max(0, 100 * (1 - m.downtimeSec / total)) : null;
  }
  const [totals] = await sql<{ incidents: number; acked: number; mttaSec: number | null; mttrSec: number | null }[]>`
    select count(*)::int as incidents, count(i.acknowledged_at)::int as acked,
      avg(extract(epoch from (i.acknowledged_at - i.started_at))) filter (where i.acknowledged_at is not null)::float8 as mtta_sec,
      avg(extract(epoch from (i.resolved_at - i.started_at))) filter (where i.resolved_at is not null)::float8 as mttr_sec
    from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${orgId} and i.started_at > ${since}`;
  const bySeverity = await sql<{ severity: string; count: number }[]>`
    select i.severity, count(*)::int as count from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${orgId} and i.started_at > ${since} group by i.severity`;
  // who was paged and who acknowledged: the on-call load per person
  const people = await sql<{ id: number; email: string; pages: number; acks: number; outOfHours: number }[]>`
    with pages as (
      select (jsonb_array_elements_text(e.details->'userIds'))::int as user_id, e.created_at
      from incident_events e join incidents i on i.id = e.incident_id join monitors m on m.id = i.monitor_id
      where m.org_id = ${orgId} and e.kind = 'notified' and e.created_at > ${since}
    ), acks as (
      select e.user_id, count(*)::int as n from incident_events e join incidents i on i.id = e.incident_id join monitors m on m.id = i.monitor_id
      where m.org_id = ${orgId} and e.kind = 'acknowledged' and e.created_at > ${since} and e.user_id is not null group by e.user_id
    )
    select u.id, u.email,
      (select count(*)::int from pages p where p.user_id = u.id) as pages,
      coalesce((select n from acks a where a.user_id = u.id), 0) as acks,
      (select count(*)::int from pages p where p.user_id = u.id
         and (extract(hour from p.created_at at time zone ${APP_TIMEZONE}) not between 8 and 17
              or extract(isodow from p.created_at at time zone ${APP_TIMEZONE}) > 5)) as out_of_hours
    from memberships ms join users u on u.id = ms.user_id where ms.org_id = ${orgId}
    order by pages desc, u.email`;
  return { since, monitors, totals, bySeverity, people };
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // quote, and neutralize spreadsheet formulas
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) || safe !== s ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
