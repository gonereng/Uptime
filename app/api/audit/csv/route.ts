import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { toCsv } from "@/lib/reports";

export const dynamic = "force-dynamic";

/** The organization's complete audit log as CSV, for compliance reviews. */
export async function GET() {
  const ctx = await getCtx();
  if (!can(ctx, "admin")) return new Response("Forbidden", { status: 403 });
  const rows = await sql<{ createdAt: Date; email: string | null; action: string; details: Record<string, unknown> }[]>`
    select a.created_at, u.email, a.action, a.details from audit_log a left join users u on u.id = a.user_id
    where a.org_id = ${ctx.org.id} order by a.created_at desc`;
  const csv = toCsv([
    ["time_utc", "user", "action", "details"],
    ...rows.map((r) => [r.createdAt.toISOString(), r.email ?? "", r.action, JSON.stringify(r.details)]),
  ]);
  return new Response("﻿" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="audit-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
