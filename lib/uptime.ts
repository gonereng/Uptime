import { sql } from "./db";
import type { Incident } from "./types";

const DAY = 86_400_000;

/** Seconds of downtime of the given incidents that overlap [from, to]. */
export function downtimeWithin(incidents: Pick<Incident, "startedAt" | "resolvedAt">[], from: number, to: number): number {
  let total = 0;
  for (const i of incidents) {
    const start = Math.max(i.startedAt.getTime(), from);
    const end = Math.min(i.resolvedAt?.getTime() ?? Date.now(), to);
    if (end > start) total += end - start;
  }
  return total / 1000;
}

/** Uptime percentage over the last `days` days, counting only time since the monitor was created. */
export function uptimePercent(
  incidents: Pick<Incident, "startedAt" | "resolvedAt">[],
  createdAt: Date,
  days: number,
  now = Date.now(),
): number | null {
  const from = Math.max(now - days * DAY, createdAt.getTime());
  const span = (now - from) / 1000;
  if (span <= 0) return null;
  return Math.max(0, 100 * (1 - downtimeWithin(incidents, from, now) / span));
}

export async function incidentsSince(monitorIds: number[], days: number): Promise<Map<number, Incident[]>> {
  const map = new Map<number, Incident[]>();
  if (monitorIds.length === 0) return map;
  const rows = await sql<Incident[]>`
    select * from incidents
    where monitor_id in ${sql(monitorIds)}
      and coalesce(resolved_at, now()) > now() - make_interval(days => ${days})
    order by started_at desc`;
  for (const r of rows) {
    if (!map.has(r.monitorId)) map.set(r.monitorId, []);
    map.get(r.monitorId)!.push(r);
  }
  return map;
}

export type DayBar = { day: string; uptime: number | null };

/** Per-day uptime for the last `days` days (oldest first), for status-page style bars. */
export function dailyBars(incidents: Pick<Incident, "startedAt" | "resolvedAt">[], createdAt: Date, days: number): DayBar[] {
  const bars: DayBar[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const dayStart = today.getTime() - i * DAY;
    const from = Math.max(dayStart, createdAt.getTime());
    const to = Math.min(dayStart + DAY, now);
    const label = new Date(dayStart).toISOString().slice(0, 10);
    if (to <= from) {
      bars.push({ day: label, uptime: null });
      continue;
    }
    const down = downtimeWithin(incidents, from, to);
    bars.push({ day: label, uptime: Math.max(0, 100 * (1 - down / ((to - from) / 1000))) });
  }
  return bars;
}
