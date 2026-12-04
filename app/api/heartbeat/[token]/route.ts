import { sql } from "@/lib/db";
import { markUp } from "@/lib/incidents";
import type { Monitor } from "@/lib/types";

export const dynamic = "force-dynamic";

async function handle(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [m] = await sql<Monitor[]>`
    update monitors set last_heartbeat_at = now(), last_checked_at = now(), consecutive_failures = 0, last_error = null
    where heartbeat_token = ${token} and type = 'heartbeat'
    returning *`;
  if (!m) return new Response("Unknown heartbeat token\n", { status: 404 });
  if (!m.active) return new Response("Monitor is paused\n", { status: 200 });
  await sql`insert into check_results (monitor_id, ok) values (${m.id}, true)`;
  if (m.status !== "up") await markUp(m);
  return new Response("OK\n", { status: 200 });
}

export const GET = handle;
export const POST = handle;
export const HEAD = handle;
