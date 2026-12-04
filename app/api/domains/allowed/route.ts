import { sql } from "@/lib/db";
import { plansWith } from "@/lib/plans";

// Caddy's on-demand TLS asks this endpoint before requesting a certificate for an unknown domain,
// so certificates are only issued for domains a customer configured.
export async function GET(req: Request) {
  const domain = new URL(req.url).searchParams.get("domain")?.toLowerCase() ?? "";
  const [row] = await sql`
    select 1 from status_pages p join orgs o on o.id = p.org_id
    where p.custom_domain = ${domain} and o.effective_plan = any(${plansWith("customDomain")}::text[])`;
  return new Response(row ? "ok" : "unknown domain", { status: row ? 200 : 404 });
}
