import { randomBytes } from "node:crypto";
import { sql } from "./db";
import { closeOpenIncident } from "./incidents";
import { parseHeaders, type MonitorInput } from "./validation";

export const newMonitorToken = () => randomBytes(18).toString("base64url");
export const isPassive = (type: string) => type === "heartbeat" || type === "external";

/** Database columns for validated monitor input (shared by the dashboard form and the REST API). */
export function monitorFields(v: MonitorInput) {
  const isHttp = v.type === "http" || v.type === "keyword";
  return {
    name: v.name,
    type: v.type,
    url: isHttp ? v.url!.trim() : null,
    hostname: ["ping", "port", "ssl"].includes(v.type) ? v.hostname!.trim().replace(/^\[|\]$/g, "") : null,
    port: v.type === "port" ? v.port! : v.type === "ssl" ? (v.port ?? 443) : null,
    method: isHttp ? v.method : "GET",
    expectedStatus: v.expectedStatus,
    keyword: v.type === "keyword" ? v.keyword! : null,
    keywordMode: v.keywordMode,
    headers: isHttp ? parseHeaders(v.headers) : {},
    body: isHttp ? (v.body ?? null) : null,
    followRedirects: v.followRedirects,
    ignoreTlsErrors: v.ignoreTlsErrors,
    timeoutMs: v.timeoutSec * 1000,
    intervalSec: v.intervalSec,
    heartbeatGraceSec: v.heartbeatGraceSec,
    escalationPolicyId: v.escalationPolicyId ?? null,
  };
}

export async function pauseMonitor(id: number) {
  await closeOpenIncident(id);
  await sql`update monitors set active = false, status = 'paused', paused_by_plan = false where id = ${id}`;
}

/** Returns false if the plan's monitor limit is reached. */
export async function resumeMonitor(orgId: number, id: number, maxActive: number): Promise<boolean> {
  const [{ active }] = await sql<{ active: number }[]>`select count(*)::int as active from monitors where org_id = ${orgId} and active`;
  if (active >= maxActive) return false;
  await sql`update monitors set active = true, status = 'pending', consecutive_failures = 0,
              activated_at = now(), next_check_at = now(), paused_by_plan = false where id = ${id}`;
  return true;
}
