import { sql } from "./db";

/** Records who changed what in an organization. */
export async function audit(
  ctx: { org: { id: number }; user: { id: number | null } },
  action: string,
  details: Record<string, string | number | boolean | null> = {},
) {
  await sql`insert into audit_log (org_id, user_id, action, details)
            values (${ctx.org.id}, ${ctx.user.id}, ${action}, ${sql.json(details)})`;
}
