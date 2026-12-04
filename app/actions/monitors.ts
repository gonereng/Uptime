"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { closeOpenIncident } from "@/lib/incidents";
import type { Monitor } from "@/lib/types";
import { issueMessage, monitorSchema, parseHeaders } from "@/lib/validation";
import { guarded } from "./guard";
import type { FormState } from "./types";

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

export async function saveMonitor(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const id = formData.get("id") ? Number(formData.get("id")) : null;
    const parsed = monitorSchema.safeParse(readForm(formData));
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issueMessage(t, issue.message);
      return { error: t("err.fixFields"), fieldErrors };
    }
    const v = parsed.data;
    if (v.type !== "heartbeat" && v.intervalSec < ctx.limits.minIntervalSec) {
      const msg = t("err.minInterval", { n: ctx.limits.minIntervalSec });
      return { error: t("err.fixFields"), fieldErrors: { intervalSec: msg } };
    }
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
      const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from monitors where org_id = ${ctx.org.id}`;
      if (count >= ctx.limits.monitors) return { error: t("monitor.limit", { n: ctx.limits.monitors }) };
      const [row] = await sql<{ id: number }[]>`
        insert into monitors ${sql({
          ...fields,
          headers: sql.json(fields.headers),
          orgId: ctx.org.id,
          heartbeatToken: v.type === "heartbeat" ? randomBytes(18).toString("base64url") : null,
        })}
        returning id`;
      monitorId = row.id;
      await audit(ctx, "monitor.created", { id: monitorId, name: v.name, type: v.type });
    } else {
      const [existing] = await sql<Monitor[]>`select * from monitors where id = ${id} and org_id = ${ctx.org.id}`;
      if (!existing) return { error: t("err.notFound") };
      const checkChanged =
        (["type", "url", "hostname", "port", "method", "expectedStatus", "keyword", "keywordMode", "body"] as const).some(
          (k) => existing[k] !== fields[k],
        ) || JSON.stringify(existing.headers) !== JSON.stringify(fields.headers);
      await sql`
        update monitors set ${sql({ ...fields, headers: sql.json(fields.headers) })},
          heartbeat_token = coalesce(heartbeat_token, ${v.type === "heartbeat" ? randomBytes(18).toString("base64url") : null}),
          next_check_at = now()
        where id = ${id}`;
      if (checkChanged && existing.active && existing.status !== "maintenance") {
        // a different target means the old state no longer applies
        await closeOpenIncident(id);
        await sql`update monitors set status = 'pending', consecutive_failures = 0, last_error = null,
                    ssl_last_alert_days = null, activated_at = now() where id = ${id}`;
      }
      monitorId = id;
      await audit(ctx, "monitor.updated", { id, name: v.name });
    }

    await sql.begin(async (tx) => {
      await tx`delete from monitor_channels where monitor_id = ${monitorId}`;
      if (v.channelIds.length) {
        await tx`
          insert into monitor_channels (monitor_id, channel_id)
          select ${monitorId}, id from alert_channels where org_id = ${ctx.org.id} and id in ${tx(v.channelIds)}`;
      }
    });

    revalidatePath("/dashboard");
    redirect(`/dashboard/monitors/${monitorId}`);
  });
}

export async function togglePause(formData: FormData) {
  const ctx = await requireRole("editor");
  const id = Number(formData.get("id"));
  const [m] = await sql<{ active: boolean; name: string }[]>`select active, name from monitors where id = ${id} and org_id = ${ctx.org.id}`;
  if (!m) return;
  if (m.active) {
    await closeOpenIncident(id);
    await sql`update monitors set active = false, status = 'paused', paused_by_plan = false where id = ${id}`;
  } else {
    const [{ active }] = await sql<{ active: number }[]>`select count(*)::int as active from monitors where org_id = ${ctx.org.id} and active`;
    if (active >= ctx.limits.monitors) redirect(`/dashboard/monitors/${id}?limit=1`);
    await sql`update monitors set active = true, status = 'pending', consecutive_failures = 0,
                activated_at = now(), next_check_at = now(), paused_by_plan = false where id = ${id}`;
  }
  await audit(ctx, m.active ? "monitor.paused" : "monitor.resumed", { id, name: m.name });
  revalidatePath(`/dashboard/monitors/${id}`);
  revalidatePath("/dashboard");
}

export async function deleteMonitor(formData: FormData) {
  const ctx = await requireRole("editor");
  const [m] = await sql<{ id: number; name: string }[]>`
    delete from monitors where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning id, name`;
  if (m) await audit(ctx, "monitor.deleted", { id: m.id, name: m.name });
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

/** Root cause and comments on an automatic (monitor) incident. */
async function incidentInOrg(incidentId: number, orgId: number) {
  const [row] = await sql<{ id: number; monitorId: number }[]>`
    select i.id, i.monitor_id from incidents i join monitors m on m.id = i.monitor_id
    where i.id = ${incidentId} and m.org_id = ${orgId}`;
  return row;
}

export async function saveRootCause(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const inc = await incidentInOrg(Number(formData.get("incidentId")), ctx.org.id);
    if (!inc) return { error: t("err.notFound") };
    const rootCause = String(formData.get("rootCause") ?? "").trim().slice(0, 5000) || null;
    await sql`update incidents set root_cause = ${rootCause} where id = ${inc.id}`;
    await audit(ctx, "incident.root_cause", { incident: inc.id });
    revalidatePath(`/dashboard/monitors/${inc.monitorId}/incidents/${inc.id}`);
    return { ok: t("common.saved") };
  });
}

export async function addIncidentComment(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const inc = await incidentInOrg(Number(formData.get("incidentId")), ctx.org.id);
    if (!inc) return { error: t("err.notFound") };
    const body = String(formData.get("body") ?? "").trim();
    if (!body || body.length > 5000) return { error: t("err.fieldRequired") };
    await sql`insert into incident_comments (incident_id, user_id, body) values (${inc.id}, ${ctx.user.id}, ${body})`;
    revalidatePath(`/dashboard/monitors/${inc.monitorId}/incidents/${inc.id}`);
    return { ok: t("common.saved") };
  });
}
