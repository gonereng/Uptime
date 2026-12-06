import { apiError, authenticate, incidentJson, json } from "@/lib/api";
import { sql } from "@/lib/db";
import { acknowledgeIncident } from "@/lib/escalation";
import type { Incident } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await authenticate(req, "editor");
  if (ctx instanceof Response) return ctx;
  const id = Number((await params).id);
  const [inc] = await sql<Incident[]>`
    select i.* from incidents i join monitors m on m.id = i.monitor_id where i.id = ${id} and m.org_id = ${ctx.org.id}`;
  if (!inc) return apiError(404, "Incident not found.");
  if (inc.resolvedAt) return apiError(409, "Incident is already resolved.");
  await acknowledgeIncident(id, ctx.user.id, "api");
  const [updated] = await sql<Incident[]>`select * from incidents where id = ${id}`;
  return json({ data: incidentJson(updated) });
}
