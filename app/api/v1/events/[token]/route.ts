import { apiError, json, readJson } from "@/lib/api";
import { tooManyAttempts } from "@/lib/auth";
import { sql } from "@/lib/db";
import { logIncidentEvent } from "@/lib/escalation";
import { markDown, markUp } from "@/lib/incidents";
import { parseEvent } from "@/lib/events";
import type { Monitor } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Events from other tools for an "external" monitor. The URL token is the credential.
 * Accepts Prometheus Alertmanager and Grafana webhooks, and a generic {"action": "trigger"|"resolve"} body.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (tooManyAttempts(`events:${token}`, 120, 60_000)) return apiError(429, "Rate limit exceeded (120 events per minute).");
  const [m] = await sql<Monitor[]>`select * from monitors where heartbeat_token = ${token} and type = 'external'`;
  if (!m) return apiError(404, "Unknown events token.");
  const body = await readJson(req);
  if (!body) return apiError(400, "Body must be a JSON object.");
  const ev = parseEvent(body);
  if (!ev) return apiError(422, "Could not read the event. Send {\"action\": \"trigger\" | \"resolve\", \"summary\": \"…\"}.");
  if (!m.active) return json({ status: "ignored", reason: "monitor paused" }, 202);
  await sql`update monitors set last_checked_at = now(), last_error = ${ev.action === "trigger" ? ev.summary : null} where id = ${m.id}`;

  if (ev.action === "trigger") {
    const opened = await markDown(m, ev.summary, ev.severity);
    if (opened) await sql`insert into check_results (monitor_id, ok, error) values (${m.id}, false, ${ev.summary})`;
    const [inc] = await sql<{ id: number }[]>`select id from incidents where monitor_id = ${m.id} and resolved_at is null`;
    return json({ status: opened ? "triggered" : "already_open", incident_id: inc?.id ?? null }, 202);
  }
  const [inc] = await sql<{ id: number }[]>`select id from incidents where monitor_id = ${m.id} and resolved_at is null`;
  const resolved = await markUp(m);
  if (resolved) await sql`insert into check_results (monitor_id, ok) values (${m.id}, true)`;
  if (resolved && inc) await logIncidentEvent(inc.id, "resolved_by_event", null, { summary: ev.summary });
  return json({ status: resolved ? "resolved" : "no_open_incident", incident_id: inc?.id ?? null }, 202);
}
