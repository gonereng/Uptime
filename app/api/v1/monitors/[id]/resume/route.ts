import { apiError, authenticate, json, monitorJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { pauseMonitor, resumeMonitor } from "@/lib/monitors";
import type { Monitor } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await authenticate(req, "editor");
  if (ctx instanceof Response) return ctx;
  const id = Number((await params).id);
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${id} and org_id = ${ctx.org.id}`;
  if (!m) return apiError(404, "Monitor not found.");
  if (!m.active && !(await resumeMonitor(ctx.org.id, id, ctx.limits.monitors))) {
    return apiError(403, `Monitor limit of your plan reached (${ctx.limits.monitors}).`);
  }
  if (!m.active) await audit(ctx, "monitor.resumed", { id, name: m.name, via: "api" });
  const [updated] = await sql<Monitor[]>`select * from monitors where id = ${id}`;
  return json({ data: monitorJson(updated) });
}
