import { authenticate, incidentJson, json } from "@/lib/api";
import { sql } from "@/lib/db";
import type { Incident } from "@/lib/types";

export const dynamic = "force-dynamic";

/** ?status=open (default: unresolved) | all, &limit=1..200 (default 50), &monitor_id=… */
export async function GET(req: Request) {
  const ctx = await authenticate(req, "viewer");
  if (ctx instanceof Response) return ctx;
  const q = new URL(req.url).searchParams;
  const all = q.get("status") === "all";
  const limit = Math.min(200, Math.max(1, Number(q.get("limit")) || 50));
  const monitorId = q.get("monitor_id") ? Number(q.get("monitor_id")) : null;
  const rows = await sql<(Incident & { monitorName: string })[]>`
    select i.*, m.name as monitor_name from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${ctx.org.id} ${all ? sql`` : sql`and i.resolved_at is null`}
      ${monitorId ? sql`and m.id = ${monitorId}` : sql``}
    order by i.started_at desc limit ${limit}`;
  return json({ data: rows.map(incidentJson) });
}
