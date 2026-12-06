import { MonitorForm } from "@/components/MonitorForm";
import { requirePageRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";
import { sql } from "@/lib/db";

export default async function NewMonitorPage() {
  const ctx = await requirePageRole("editor");
  const { t } = await getT();
  const channels = await sql<{ id: number; name: string; type: string }[]>`
    select id, name, type from alert_channels where org_id = ${ctx.org.id} order by name`;
  return (
    <>
      <h1>{t("monitor.new")}</h1>
      <MonitorForm
        channels={channels}
        minInterval={ctx.limits.minIntervalSec}
        enterprise={ctx.limits.enterprise}
        policies={await sql<{ id: number; name: string }[]>`select id, name from escalation_policies where org_id = ${ctx.org.id} order by name`}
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
          intervalSec: Math.max(300, ctx.limits.minIntervalSec),
          heartbeatGraceSec: 60,
          channelIds: channels.map((c) => c.id),
          escalationPolicyId: null,
        }}
      />
    </>
  );
}
