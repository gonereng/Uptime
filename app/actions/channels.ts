"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";
import { sendToChannel } from "@/lib/notify";
import type { AlertChannel } from "@/lib/types";
import { issueMessage, parseChannel } from "@/lib/validation";
import { guarded } from "./guard";
import type { FormState } from "./types";

export async function createChannel(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const parsed = parseChannel(Object.fromEntries(formData.entries()));
    if (!parsed.ok) return { error: issueMessage(t, parsed.error) };
    const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from alert_channels where org_id = ${ctx.org.id}`;
    if (count >= limits.channelsPerOrg) return { error: t("channel.limit") };
    await sql`insert into alert_channels (org_id, type, name, config)
              values (${ctx.org.id}, ${parsed.type}, ${parsed.name}, ${sql.json(parsed.config)})`;
    await audit(ctx, "channel.created", { type: parsed.type, name: parsed.name });
    revalidatePath("/dashboard/channels");
    return { ok: t("channel.added") };
  });
}

export async function deleteChannel(formData: FormData) {
  const ctx = await requireRole("editor");
  const [c] = await sql<{ name: string }[]>`
    delete from alert_channels where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning name`;
  if (c) await audit(ctx, "channel.deleted", { name: c.name });
  revalidatePath("/dashboard/channels");
}

export async function testChannel(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const [channel] = await sql<AlertChannel[]>`
      select * from alert_channels where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id}`;
    if (!channel) return { error: t("err.notFound") };
    try {
      await sendToChannel(channel, { kind: "test", monitorId: 0, monitorName: "Test", target: "", at: new Date() }, ctx.org.language);
      return { ok: t("channel.testSent") };
    } catch (err) {
      return { error: t("channel.testFailed", { error: (err as Error).message }) };
    }
  });
}
