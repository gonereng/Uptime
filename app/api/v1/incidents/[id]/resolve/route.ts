import { apiError, authenticate, incidentJson, json } from "@/lib/api";
import { sql } from "@/lib/db";
import { logIncidentEvent } from "@/lib/escalation";
import { markUp } from "@/lib/incidents";
import type { Incident, Monitor } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Only incidents of external (events API) monitors can be resolved by hand; checked monitors resolve themselves. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await authenticate(req, "editor");
  if (ctx instanceof Response) return ctx;
  const id = Number((await params).id);
  const [row] = await sql<Incident[]>`
    select i.* from incidents i join monitors m on m.id = i.monitor_id where i.id = ${id} and m.org_id = ${ctx.org.id}`;
  if (!row) return apiError(404, "Incident not found.");
  if (row.resolvedAt) return apiError(409, "Incident is already resolved.");
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${row.monitorId}`;
  if (m.type !== "external") return apiError(409, "Only incidents of external monitors can be resolved through the API.");
  await markUp(m);
  await logIncidentEvent(id, "resolved_manually", ctx.user.id, { via: "api" });
  const [updated] = await sql<Incident[]>`select * from incidents where id = ${id}`;
  return json({ data: incidentJson(updated) });
}
