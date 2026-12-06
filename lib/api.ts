import { randomBytes } from "node:crypto";
import { sha256, tooManyAttempts } from "./auth";
import { sql } from "./db";
import { planLimits, effectivePlan, type PlanId, type PlanLimits } from "./plans";
import type { Incident, Monitor } from "./types";

/**
 * REST API authentication. Keys look like "uk_3f9a2c1b_<secret>"; only a SHA-256 hash is stored.
 * A key acts with its own role (viewer = read, editor = read and write) in one organization.
 */
export type ApiCtx = {
  keyId: number;
  role: "viewer" | "editor";
  org: { id: number; name: string };
  user: { id: number | null };
  limits: PlanLimits;
};

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const prefix = randomBytes(4).toString("hex");
  const token = `uk_${prefix}_${randomBytes(24).toString("base64url")}`;
  return { token, prefix, hash: sha256(token) };
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export const apiError = (status: number, message: string) => json({ error: message }, status);

/** Returns the key's context, or a Response to send back (401/403/429). */
export async function authenticate(req: Request, min: "viewer" | "editor"): Promise<ApiCtx | Response> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return apiError(401, "Missing API key. Send 'Authorization: Bearer <key>'.");
  const [row] = await sql<{ id: number; role: "viewer" | "editor"; orgId: number; orgName: string; effectivePlan: PlanId; createdBy: number | null }[]>`
    select k.id, k.role, k.org_id, o.name as org_name, o.effective_plan, k.created_by
    from api_keys k join orgs o on o.id = k.org_id where k.token_hash = ${sha256(token)}`;
  if (!row) return apiError(401, "Invalid API key.");
  if (tooManyAttempts(`api:${row.id}`, 600, 60_000)) return apiError(429, "Rate limit exceeded (600 requests per minute).");
  const limits = planLimits(effectivePlan(row));
  if (!limits.enterprise) return apiError(403, "The REST API is part of the Business plan.");
  if (min === "editor" && row.role !== "editor") return apiError(403, "This API key is read-only.");
  // at most one write per minute for last_used_at
  await sql`update api_keys set last_used_at = now() where id = ${row.id} and (last_used_at is null or last_used_at < now() - interval '1 minute')`;
  return { keyId: row.id, role: row.role, org: { id: row.orgId, name: row.orgName }, user: { id: row.createdBy }, limits };
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// --- serializers: a stable public shape, independent of the table layout ------------

export function monitorJson(m: Monitor) {
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    status: m.status,
    active: m.active,
    url: m.url,
    hostname: m.hostname,
    port: m.port,
    interval_sec: m.intervalSec,
    last_checked_at: m.lastCheckedAt,
    last_error: m.lastError,
    escalation_policy_id: m.escalationPolicyId,
    created_at: m.createdAt,
  };
}

export function incidentJson(i: Incident & { monitorName?: string }) {
  return {
    id: i.id,
    monitor_id: i.monitorId,
    monitor_name: i.monitorName,
    status: i.resolvedAt ? "resolved" : i.acknowledgedAt ? "acknowledged" : "open",
    severity: i.severity,
    cause: i.cause,
    started_at: i.startedAt,
    acknowledged_at: i.acknowledgedAt,
    acknowledged_by: i.acknowledgedBy,
    resolved_at: i.resolvedAt,
    assignee_id: i.assigneeId,
  };
}
