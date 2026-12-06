import { notFound } from "next/navigation";
import { MonitorForm } from "@/components/MonitorForm";
import { requirePageRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";
import { sql } from "@/lib/db";
import type { Monitor } from "@/lib/types";
import { headersToText } from "@/lib/validation";

export default async function EditMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${id} and org_id = ${ctx.org.id}`;
  if (!m) notFound();
  const channels = await sql<{ id: number; name: string; type: string }[]>`
    select id, name, type from alert_channels where org_id = ${ctx.org.id} order by name`;
  const attached = await sql<{ channelId: number }[]>`select channel_id from monitor_channels where monitor_id = ${id}`;
  return (
    <>
      <h1>{t("monitor.editTitle", { name: m.name })}</h1>
      <MonitorForm
        channels={channels}
        minInterval={ctx.limits.minIntervalSec}
        enterprise={ctx.limits.enterprise}
        policies={await sql<{ id: number; name: string }[]>`select id, name from escalation_policies where org_id = ${ctx.org.id} order by name`}
        initial={{
          id: m.id,
          name: m.name,
          type: m.type,
          url: m.url ?? "",
          hostname: m.hostname ?? "",
          port: m.port ? String(m.port) : "",
          method: m.method,
          expectedStatus: m.expectedStatus,
          keyword: m.keyword ?? "",
          keywordMode: m.keywordMode,
          headers: headersToText(m.headers),
          body: m.body ?? "",
          followRedirects: m.followRedirects,
          ignoreTlsErrors: m.ignoreTlsErrors,
          timeoutSec: Math.round(m.timeoutMs / 1000),
          intervalSec: m.intervalSec,
          heartbeatGraceSec: m.heartbeatGraceSec,
          channelIds: attached.map((a) => a.channelId),
          escalationPolicyId: m.escalationPolicyId,
        }}
      />
    </>
  );
}
