"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { sendToChannel } from "@/lib/notify";
import type { AlertChannel } from "@/lib/types";
import { channelSchema } from "@/lib/validation";

export type ChannelFormState = { error?: string; ok?: string } | undefined;

export async function createChannel(_: ChannelFormState, formData: FormData): Promise<ChannelFormState> {
  const user = await requireUser();
  const raw = Object.fromEntries(formData.entries());
  const parsed = channelSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { type, name, ...config } = parsed.data;
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from alert_channels where user_id = ${user.id}`;
  if (count >= 50) return { error: "Too many alert channels." };
  await sql`insert into alert_channels (user_id, type, name, config)
            values (${user.id}, ${type}, ${name}, ${sql.json(config as Record<string, string>)})`;
  revalidatePath("/dashboard/channels");
  return { ok: "Channel added." };
}

export async function deleteChannel(formData: FormData) {
  const user = await requireUser();
  await sql`delete from alert_channels where id = ${Number(formData.get("id"))} and user_id = ${user.id}`;
  revalidatePath("/dashboard/channels");
}

export async function testChannel(_: ChannelFormState, formData: FormData): Promise<ChannelFormState> {
  const user = await requireUser();
  const [channel] = await sql<AlertChannel[]>`
    select * from alert_channels where id = ${Number(formData.get("id"))} and user_id = ${user.id}`;
  if (!channel) return { error: "Channel not found." };
  try {
    await sendToChannel(channel, { kind: "test", monitorId: 0, monitorName: "Test", target: "", at: new Date() });
    return { ok: "Test alert sent." };
  } catch (err) {
    return { error: `Failed: ${(err as Error).message}` };
  }
}
