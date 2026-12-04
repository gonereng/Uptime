import { sql } from "./db";

export type MaintenanceWindow = {
  id: number;
  orgId: number;
  title: string;
  description: string | null;
  startsAt: Date;
  endsAt: Date;
  recurrence: "none" | "daily" | "weekly";
  showOnStatusPages: boolean;
  createdAt: Date;
};

/** Moves monitors into and out of maintenance according to the active windows (runs in the worker). */
export async function syncMaintenance() {
  const entering = await sql<{ id: number }[]>`
    update monitors set status = 'maintenance', consecutive_failures = 0
    where active and status <> 'maintenance' and id in (select monitor_id from active_maintenance)
    returning id`;
  if (entering.length) {
    // downtime that started before the window is closed silently; maintenance never counts as downtime
    await sql`update incidents set resolved_at = now()
              where resolved_at is null and monitor_id in ${sql(entering.map((m) => m.id))}`;
  }
  await sql`
    update monitors set status = 'pending', consecutive_failures = 0, next_check_at = now(), activated_at = now()
    where status = 'maintenance' and active and id not in (select monitor_id from active_maintenance)`;
}

/** Windows relevant for a status page: currently active, upcoming one-off (14 days) and recurring ones. */
export async function windowsForPage(pageId: number) {
  const rows = await sql<(MaintenanceWindow & { active: boolean })[]>`
    select distinct w.*, exists(select 1 from active_maintenance a where a.window_id = w.id) as active
    from maintenance_windows w
    join maintenance_monitors mm on mm.window_id = w.id
    join status_page_monitors spm on spm.monitor_id = mm.monitor_id and spm.status_page_id = ${pageId}
    where w.show_on_status_pages
      and (w.recurrence <> 'none' or (w.ends_at > now() and w.starts_at < now() + interval '14 days'))
    order by w.starts_at`;
  return rows;
}
