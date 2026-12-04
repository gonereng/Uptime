import { MonitorForm } from "@/components/MonitorForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { MIN_INTERVAL_SEC } from "@/lib/validation";

export default async function NewMonitorPage() {
  const user = await requireUser();
  const channels = await sql<{ id: number; name: string; type: string }[]>`
    select id, name, type from alert_channels where user_id = ${user.id} order by name`;
  return (
    <>
      <h1>New monitor</h1>
      <MonitorForm
        channels={channels}
        minInterval={MIN_INTERVAL_SEC}
        initial={{
          name: "",
          type: "http",
          url: "",
          hostname: "",
          port: "",
          method: "GET",
          expectedStatus: "200-399",
          keyword: "",
          keywordMode: "present",
          headers: "",
          body: "",
          followRedirects: true,
          ignoreTlsErrors: false,
          timeoutSec: 10,
          intervalSec: Math.max(300, MIN_INTERVAL_SEC),
          heartbeatGraceSec: 60,
          channelIds: channels.map((c) => c.id),
        }}
      />
    </>
  );
}
