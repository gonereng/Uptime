import { apiError, authenticate, json, monitorJson, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { isPassive, monitorFields, newMonitorToken } from "@/lib/monitors";
import type { Monitor } from "@/lib/types";
import { monitorSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await authenticate(req, "viewer");
  if (ctx instanceof Response) return ctx;
  const rows = await sql<Monitor[]>`select * from monitors where org_id = ${ctx.org.id} order by name`;
  return json({ data: rows.map(monitorJson) });
}

/** Creates a monitor. Body: name, type, url | hostname (+ port), interval_sec, … (snake_case or camelCase). */
export async function POST(req: Request) {
  const ctx = await authenticate(req, "editor");
  if (ctx instanceof Response) return ctx;
  const body = await readJson(req);
  if (!body) return apiError(400, "Body must be a JSON object.");
  const pick = (...keys: string[]) => keys.map((k) => body[k]).find((v) => v !== undefined && v !== null);
  const headers = pick("headers");
  const parsed = monitorSchema.safeParse({
    name: pick("name"),
    type: pick("type") ?? "http",
    url: pick("url"),
    hostname: pick("hostname"),
    port: pick("port"),
    method: pick("method"),
    expectedStatus: pick("expected_status", "expectedStatus"),
    keyword: pick("keyword"),
    keywordMode: pick("keyword_mode", "keywordMode"),
    headers:
      headers && typeof headers === "object"
        ? Object.entries(headers as Record<string, string>).map(([k, v]) => `${k}: ${v}`).join("\n")
        : undefined,
    body: pick("body"),
    followRedirects: pick("follow_redirects", "followRedirects") ?? true,
    ignoreTlsErrors: pick("ignore_tls_errors", "ignoreTlsErrors") ?? false,
    timeoutSec: pick("timeout_sec", "timeoutSec"),
    intervalSec: pick("interval_sec", "intervalSec") ?? 300,
    heartbeatGraceSec: pick("heartbeat_grace_sec", "heartbeatGraceSec"),
    escalationPolicyId: pick("escalation_policy_id", "escalationPolicyId"),
  });
  if (!parsed.success) {
    return json({ error: "Validation failed.", issues: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })) }, 422);
  }
  const v = parsed.data;
  if (!isPassive(v.type) && v.intervalSec < ctx.limits.minIntervalSec) {
    return apiError(422, `interval_sec must be at least ${ctx.limits.minIntervalSec} on your plan.`);
  }
  if (v.escalationPolicyId) {
    const [p] = await sql`select 1 from escalation_policies where id = ${v.escalationPolicyId} and org_id = ${ctx.org.id}`;
    if (!p) return apiError(422, "escalation_policy_id not found.");
  }
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from monitors where org_id = ${ctx.org.id}`;
  if (count >= ctx.limits.monitors) return apiError(403, `Monitor limit of your plan reached (${ctx.limits.monitors}).`);
  const fields = monitorFields(v);
  const [m] = await sql<Monitor[]>`
    insert into monitors ${sql({
      ...fields,
      headers: sql.json(fields.headers),
      orgId: ctx.org.id,
      heartbeatToken: isPassive(v.type) ? newMonitorToken() : null,
    })}
    returning *`;
  await audit(ctx, "monitor.created", { id: m.id, name: m.name, type: m.type, via: "api" });
  return json({ data: { ...monitorJson(m), token: m.heartbeatToken } }, 201);
}
