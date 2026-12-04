import { notFound } from "next/navigation";
import { MonitorForm } from "@/components/MonitorForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Monitor } from "@/lib/types";
import { MIN_INTERVAL_SEC, headersToText } from "@/lib/validation";

export default async function EditMonitorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [m] = await sql<Monitor[]>`select * from monitors where id = ${id} and user_id = ${user.id}`;
  if (!m) notFound();
  const channels = await sql<{ id: number; name: string; type: string }[]>`
    select id, name, type from alert_channels where user_id = ${user.id} order by name`;
  const attached = await sql<{ channelId: number }[]>`select channel_id from monitor_channels where monitor_id = ${id}`;
  return (
    <>
      <h1>Edit {m.name}</h1>
      <MonitorForm
        channels={channels}
        minInterval={MIN_INTERVAL_SEC}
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
        }}
      />
    </>
  );
}
