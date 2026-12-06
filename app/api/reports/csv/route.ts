import { getCtx } from "@/lib/auth";
import { incidentReport, reportDays, toCsv } from "@/lib/reports";

export const dynamic = "force-dynamic";

/** Per-monitor report as CSV (Excel and LibreOffice open it directly). */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx.limits.enterprise) return new Response("Not in your plan", { status: 403 });
  const days = reportDays(new URL(req.url).searchParams.get("days"));
  const r = await incidentReport(ctx.org.id, days);
  const round = (v: number | null) => (v === null ? "" : Math.round(v));
  const rows: unknown[][] = [
    ["monitor_id", "monitor", "uptime_percent", "incidents", "downtime_sec", "mtta_sec", "mttr_sec"],
    ...r.monitors.map((m) => [m.id, m.name, m.uptime === null ? "" : m.uptime.toFixed(3), m.incidents, round(m.downtimeSec), round(m.mttaSec), round(m.mttrSec)]),
    [],
    ["user", "pages", "pages_out_of_hours", "acknowledged"],
    ...r.people.map((p) => [p.email, p.pages, p.outOfHours, p.acks]),
  ];
  return new Response("﻿" + toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="report-${days}d-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
