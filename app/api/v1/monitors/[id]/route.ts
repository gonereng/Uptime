import { apiError, authenticate, json, monitorJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";
import type { Monitor } from "@/lib/types";
import { incidentsSince, uptimePercent } from "@/lib/uptime";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: P) {
  const ctx = await authenticate(req, "viewer");
  if (ctx instanceof Response) return ctx;
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${Number((await params).id)} and org_id = ${ctx.org.id}`;
  if (!m) return apiError(404, "Monitor not found.");
  const inc = (await incidentsSince([m.id], 30)).get(m.id) ?? [];
  const [d1, d30] = [uptimePercent(inc, m.createdAt, 1), uptimePercent(inc, m.createdAt, 30)];
  return json({ data: { ...monitorJson(m), uptime_24h: d1, uptime_30d: d30 } });
}

export async function DELETE(req: Request, { params }: P) {
  const ctx = await authenticate(req, "editor");
  if (ctx instanceof Response) return ctx;
  const [m] = await sql<{ id: number; name: string }[]>`
    delete from monitors where id = ${Number((await params).id)} and org_id = ${ctx.org.id} returning id, name`;
  if (!m) return apiError(404, "Monitor not found.");
  await audit(ctx, "monitor.deleted", { id: m.id, name: m.name, via: "api" });
  return new Response(null, { status: 204 });
}
