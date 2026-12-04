import { sql } from "./db";
import { notifyMonitor } from "./notify";
import { notifySubscribersOfMonitor } from "./statuspages";
import { monitorTarget, type Monitor } from "./types";

type MonitorRef = Pick<Monitor, "id" | "name" | "type" | "url" | "hostname" | "port" | "heartbeatToken">;

/** Transitions a monitor to DOWN, opens an incident and alerts. No-op if already down, paused or in maintenance. */
export async function markDown(m: MonitorRef, reason: string | null): Promise<boolean> {
  const changed = await sql.begin(async (tx) => {
    const rows = await tx`
      update monitors set status = 'down'
      where id = ${m.id} and active and status not in ('down', 'maintenance', 'paused')
      returning id`;
    if (rows.length === 0) return false;
    await tx`
      insert into incidents (monitor_id, started_at, cause)
      values (${m.id}, now(), ${reason})
      on conflict do nothing`;
    return true;
  });
  if (changed) {
    await notifyMonitor({ kind: "down", monitorId: m.id, monitorName: m.name, target: monitorTarget(m), reason, at: new Date() });
    await notifySubscribersOfMonitor(m.id, "down", m.name).catch((err) => console.error("[subscribers]", err));
  }
  return changed;
}

/** Transitions a monitor to UP. Resolves the open incident and sends a recovery alert if it was down. */
export async function markUp(m: MonitorRef): Promise<boolean> {
  const result = await sql.begin(async (tx) => {
    const [row] = await tx<{ status: string }[]>`select status from monitors where id = ${m.id} and active for update`;
    if (!row || row.status === "up" || row.status === "maintenance" || row.status === "paused") return null;
    await tx`update monitors set status = 'up' where id = ${m.id}`;
    if (row.status !== "down") return { wasDown: false, downtimeSec: 0 };
    const [inc] = await tx<{ startedAt: Date }[]>`
      update incidents set resolved_at = now()
      where monitor_id = ${m.id} and resolved_at is null
      returning started_at`;
    return { wasDown: true, downtimeSec: inc ? (Date.now() - inc.startedAt.getTime()) / 1000 : undefined };
  });
  if (result?.wasDown) {
    await notifyMonitor({
      kind: "up",
      monitorId: m.id,
      monitorName: m.name,
      target: monitorTarget(m),
      downtimeSec: result.downtimeSec,
      at: new Date(),
    });
    await notifySubscribersOfMonitor(m.id, "up", m.name).catch((err) => console.error("[subscribers]", err));
  }
  return result !== null;
}

/** Closes any open incident without alerting (used when a monitor is paused, edited or enters maintenance). */
export async function closeOpenIncident(monitorId: number) {
  await sql`update incidents set resolved_at = now() where monitor_id = ${monitorId} and resolved_at is null`;
}
