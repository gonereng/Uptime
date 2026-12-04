"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { closeOpenIncident } from "@/lib/incidents";
import type { Monitor } from "@/lib/types";
import { MAX_MONITORS_PER_USER, monitorSchema, parseHeaders } from "@/lib/validation";

export type MonitorFormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

function readForm(formData: FormData) {
  const str = (k: string) => {
    const v = formData.get(k);
    return v === null || v === "" ? undefined : String(v);
  };
  return {
    name: str("name"),
    type: str("type"),
    url: str("url"),
    hostname: str("hostname"),
    port: str("port"),
    method: str("method"),
    expectedStatus: str("expectedStatus"),
    keyword: str("keyword"),
    keywordMode: str("keywordMode"),
    headers: str("headers"),
    body: str("body"),
    followRedirects: formData.get("followRedirects") === "on",
    ignoreTlsErrors: formData.get("ignoreTlsErrors") === "on",
    timeoutSec: str("timeoutSec"),
    intervalSec: str("intervalSec"),
    heartbeatGraceSec: str("heartbeatGraceSec"),
    channelIds: formData.getAll("channelIds").map(String),
  };
}

export async function saveMonitor(_: MonitorFormState, formData: FormData): Promise<MonitorFormState> {
  const user = await requireUser();
  const id = formData.get("id") ? Number(formData.get("id")) : null;
  const parsed = monitorSchema.safeParse(readForm(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = parsed.data;
  const isHttp = v.type === "http" || v.type === "keyword";
  const fields = {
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
  };

  let monitorId: number;
  if (id === null) {
    const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from monitors where user_id = ${user.id}`;
    if (count >= MAX_MONITORS_PER_USER) return { error: `Your plan allows up to ${MAX_MONITORS_PER_USER} monitors.` };
    const [row] = await sql<{ id: number }[]>`
      insert into monitors ${sql({
        ...fields,
        headers: sql.json(fields.headers),
        userId: user.id,
        heartbeatToken: v.type === "heartbeat" ? randomBytes(18).toString("base64url") : null,
      })}
      returning id`;
    monitorId = row.id;
  } else {
    const [existing] = await sql<Monitor[]>`select * from monitors where id = ${id} and user_id = ${user.id}`;
    if (!existing) return { error: "Monitor not found." };
    const checkChanged = (
      ["type", "url", "hostname", "port", "method", "expectedStatus", "keyword", "keywordMode", "body"] as const
    ).some((k) => existing[k] !== fields[k]) || JSON.stringify(existing.headers) !== JSON.stringify(fields.headers);
    await sql`
      update monitors set ${sql({ ...fields, headers: sql.json(fields.headers) })},
        heartbeat_token = coalesce(heartbeat_token, ${v.type === "heartbeat" ? randomBytes(18).toString("base64url") : null}),
        next_check_at = now()
      where id = ${id}`;
    if (checkChanged && existing.active) {
      // a different target means the old state no longer applies
      await closeOpenIncident(id);
      await sql`update monitors set status = 'pending', consecutive_failures = 0, last_error = null,
                  ssl_last_alert_days = null, activated_at = now() where id = ${id}`;
    }
    monitorId = id;
  }

  await sql.begin(async (tx) => {
    await tx`delete from monitor_channels where monitor_id = ${monitorId}`;
    if (v.channelIds.length) {
      await tx`
        insert into monitor_channels (monitor_id, channel_id)
        select ${monitorId}, id from alert_channels where user_id = ${user.id} and id in ${tx(v.channelIds)}`;
    }
  });

  revalidatePath("/dashboard");
  redirect(`/dashboard/monitors/${monitorId}`);
}

export async function togglePause(formData: FormData) {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  const [m] = await sql<{ active: boolean }[]>`select active from monitors where id = ${id} and user_id = ${user.id}`;
  if (!m) return;
  if (m.active) {
    await closeOpenIncident(id);
    await sql`update monitors set active = false, status = 'paused' where id = ${id}`;
  } else {
    await sql`update monitors set active = true, status = 'pending', consecutive_failures = 0,
                activated_at = now(), next_check_at = now() where id = ${id}`;
  }
  revalidatePath(`/dashboard/monitors/${id}`);
  revalidatePath("/dashboard");
}

export async function deleteMonitor(formData: FormData) {
  const user = await requireUser();
  await sql`delete from monitors where id = ${Number(formData.get("id"))} and user_id = ${user.id}`;
  revalidatePath("/dashboard");
  redirect("/dashboard");
}
