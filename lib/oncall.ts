import { sql } from "./db";
import { fromLocalInput, toLocalInput } from "./format";

/**
 * On-call rotations. All times are in the app's time zone (APP_TIMEZONE), so a handoff at 09:00 stays at
 * 09:00 across daylight-saving changes.
 */
export type Schedule = {
  id: number;
  name: string;
  rotation: "daily" | "weekly";
  handoffTime: string; // "HH:MM" or "HH:MM:SS"
  handoffWeekday: number; // ISO 1 = Monday
  startsOn: string; // YYYY-MM-DD
  participants: number[]; // user ids in rotation order
  overrides: Override[];
};
export type Override = { id: number; userId: number; startsAt: Date; endsAt: Date };

export const MAX_LEVELS = 5; // escalation levels per policy

const DAY_MS = 86_400_000;
const dayNumber = (ymd: string) => Math.floor(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / DAY_MS);
const isoWeekday = (day: number) => ((day + 3) % 7) + 1; // day 0 = 1970-01-01, a Thursday
const dayToYmd = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const hhmm = (t: string) => t.slice(0, 5);
const minutesOf = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

/** Local calendar day on which the shift containing `at` started. */
function shiftStartDay(s: Pick<Schedule, "rotation" | "handoffTime" | "handoffWeekday">, at: Date): number {
  const local = toLocalInput(at); // YYYY-MM-DDTHH:MM
  let day = dayNumber(local.slice(0, 10));
  if (minutesOf(local.slice(11)) < minutesOf(s.handoffTime)) day -= 1;
  if (s.rotation === "weekly") day -= (isoWeekday(day) - s.handoffWeekday + 7) % 7;
  return day;
}

const shiftDays = (s: Pick<Schedule, "rotation">) => (s.rotation === "daily" ? 1 : 7);

/** Index into the participants for the shift containing `at`. */
export function shiftIndex(s: Pick<Schedule, "rotation" | "handoffTime" | "handoffWeekday" | "startsOn">, at: Date): number {
  const len = shiftDays(s);
  let first = dayNumber(s.startsOn);
  if (s.rotation === "weekly") first -= (isoWeekday(first) - s.handoffWeekday + 7) % 7;
  return Math.floor((shiftStartDay(s, at) - first) / len);
}

const pick = (participants: number[], index: number) =>
  participants.length ? participants[((index % participants.length) + participants.length) % participants.length] : null;

/** Who is on call at `at`: an override if one covers that moment, else the rotation. */
export function onCallAt(s: Schedule, at = new Date()): { userId: number | null; overrideId: number | null } {
  const o = s.overrides.find((x) => x.startsAt <= at && x.endsAt > at);
  if (o) return { userId: o.userId, overrideId: o.id };
  return { userId: pick(s.participants, shiftIndex(s, at)), overrideId: null };
}

/** The next `count` regular shifts, starting with the current one (overrides not applied). */
export function upcomingShifts(s: Schedule, count = 6, from = new Date()) {
  const len = shiftDays(s);
  const startDay = shiftStartDay(s, from);
  const index = shiftIndex(s, from);
  return Array.from({ length: count }, (_, k) => {
    const day = startDay + k * len;
    return {
      start: fromLocalInput(`${dayToYmd(day)}T${hhmm(s.handoffTime)}`)!,
      end: fromLocalInput(`${dayToYmd(day + len)}T${hhmm(s.handoffTime)}`)!,
      userId: pick(s.participants, index + k),
    };
  });
}

// --- database ---------------------------------------------------------------

export async function loadSchedules(orgId: number, ids?: number[]): Promise<Schedule[]> {
  if (ids && ids.length === 0) return [];
  const rows = await sql<Omit<Schedule, "participants" | "overrides">[]>`
    select id, name, rotation, handoff_time::text as handoff_time, handoff_weekday, starts_on::text as starts_on
    from oncall_schedules where org_id = ${orgId} ${ids ? sql`and id in ${sql(ids)}` : sql``} order by name`;
  if (rows.length === 0) return [];
  const scheduleIds = rows.map((r) => r.id);
  const parts = await sql<{ scheduleId: number; userId: number }[]>`
    select schedule_id, user_id from oncall_participants where schedule_id in ${sql(scheduleIds)} order by position`;
  const overrides = await sql<(Override & { scheduleId: number })[]>`
    select id, schedule_id, user_id, starts_at, ends_at from oncall_overrides
    where schedule_id in ${sql(scheduleIds)} and ends_at > now() - interval '1 day' order by starts_at`;
  return rows.map((r) => ({
    ...r,
    participants: parts.filter((p) => p.scheduleId === r.id).map((p) => p.userId),
    overrides: overrides.filter((o) => o.scheduleId === r.id),
  }));
}

/** User ids on call right now for the given schedules. */
export async function onCallUsers(orgId: number, scheduleIds: number[], at = new Date()): Promise<number[]> {
  const schedules = await loadSchedules(orgId, scheduleIds);
  return schedules.map((s) => onCallAt(s, at).userId).filter((u): u is number => u !== null);
}
