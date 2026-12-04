import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GDPR Art. 15/20: machine-readable export of an account's or organization's data. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  const scope = new URL(req.url).searchParams.get("scope");
  let data: Record<string, unknown>;
  if (scope === "account") {
    data = {
      user: (await sql`select id, email, language, created_at from users where id = ${ctx.user.id}`)[0],
      memberships: await sql`select o.name as organization, m.role, m.created_at from memberships m
                             join orgs o on o.id = m.org_id where m.user_id = ${ctx.user.id}`,
      sessions: await sql`select expires_at from sessions where user_id = ${ctx.user.id}`,
      comments: await sql`select body, created_at from incident_comments where user_id = ${ctx.user.id}`,
    };
  } else {
    if (!can(ctx, "admin")) return new Response("Forbidden", { status: 403 });
    const org = ctx.org.id;
    data = {
      organization: ctx.org,
      members: await sql`select u.email, m.role, m.created_at from memberships m join users u on u.id = m.user_id where m.org_id = ${org}`,
      monitors: await sql`select id, name, type, url, hostname, port, method, expected_status, keyword, keyword_mode, headers,
                          body, interval_sec, timeout_ms, active, status, created_at from monitors where org_id = ${org}`,
      incidents: await sql`select i.* from incidents i join monitors m on m.id = i.monitor_id where m.org_id = ${org}`,
      alertChannels: await sql`select id, type, name, config, created_at from alert_channels where org_id = ${org}`,
      statusPages: await sql`select id, slug, title, description, custom_domain, language, created_at from status_pages where org_id = ${org}`,
      subscribers: await sql`select p.slug, s.email, s.confirmed_at, s.created_at from status_page_subscribers s
                             join status_pages p on p.id = s.status_page_id where p.org_id = ${org}`,
      statusIncidents: await sql`select * from status_incidents where org_id = ${org}`,
      maintenanceWindows: await sql`select * from maintenance_windows where org_id = ${org}`,
      auditLog: await sql`select action, details, created_at from audit_log where org_id = ${org} order by created_at`,
    };
  }
  const name = scope === "account" ? "account" : "organization";
  return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="uptime-${name}-export.json"`,
    },
  });
}
