import { authenticate, json } from "@/lib/api";
import { sql } from "@/lib/db";
import { loadSchedules, onCallAt, upcomingShifts } from "@/lib/oncall";

export const dynamic = "force-dynamic";

/** Who is on call now, per schedule, and the next shifts. */
export async function GET(req: Request) {
  const ctx = await authenticate(req, "viewer");
  if (ctx instanceof Response) return ctx;
  const schedules = await loadSchedules(ctx.org.id);
  const users = await sql<{ id: number; email: string }[]>`
    select u.id, u.email from memberships m join users u on u.id = m.user_id where m.org_id = ${ctx.org.id}`;
  const user = (id: number | null) => (id === null ? null : { id, email: users.find((u) => u.id === id)?.email ?? null });
  const now = new Date();
  return json({
    data: schedules.map((s) => {
      const cur = onCallAt(s, now);
      return {
        id: s.id,
        name: s.name,
        rotation: s.rotation,
        on_call: user(cur.userId),
        via_override: cur.overrideId !== null,
        next_shifts: upcomingShifts(s, 4, now)
          .slice(1)
          .map((x) => ({ start: x.start, end: x.end, user: user(x.userId) })),
      };
    }),
  });
}
