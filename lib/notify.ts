import nodemailer, { type Transporter } from "nodemailer";
import { sql } from "./db";
import { formatDuration } from "./format";
import { resolvePublic } from "./netguard";
import type { AlertChannel } from "./types";

export type AlertEvent = {
  kind: "down" | "up" | "ssl_expiring" | "test";
  monitorId: number;
  monitorName: string;
  target: string;
  reason?: string | null;
  downtimeSec?: number;
  daysLeft?: number;
  at: Date;
};

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export function formatAlert(e: AlertEvent): { subject: string; text: string; emoji: string } {
  const link = `${appUrl()}/dashboard/monitors/${e.monitorId}`;
  switch (e.kind) {
    case "down":
      return {
        emoji: "🔴",
        subject: `[DOWN] ${e.monitorName} is down`,
        text: `${e.monitorName} (${e.target}) is DOWN.\nReason: ${e.reason ?? "unknown"}\nDetails: ${link}`,
      };
    case "up":
      return {
        emoji: "🟢",
        subject: `[UP] ${e.monitorName} is back up`,
        text: `${e.monitorName} (${e.target}) is UP again${
          e.downtimeSec !== undefined ? ` after ${formatDuration(e.downtimeSec)} of downtime` : ""
        }.\nDetails: ${link}`,
      };
    case "ssl_expiring":
      return {
        emoji: "🟠",
        subject: `[SSL] Certificate for ${e.monitorName} expires in ${e.daysLeft} day(s)`,
        text: `The SSL certificate of ${e.monitorName} (${e.target}) expires in ${e.daysLeft} day(s).\nDetails: ${link}`,
      };
    case "test":
      return {
        emoji: "🔔",
        subject: "Test alert",
        text: "This is a test alert. Your notification channel is working.",
      };
  }
}

let transporter: Transporter | null = null;
function mailer(): Transporter | null {
  if (!process.env.SMTP_URL) return null;
  transporter ??= nodemailer.createTransport(process.env.SMTP_URL);
  return transporter;
}

export async function sendEmail(to: string, subject: string, text: string) {
  const t = mailer();
  if (!t) {
    console.log(`[mail] SMTP_URL not configured. Would send to ${to}: ${subject}\n${text}`);
    return;
  }
  await t.sendMail({ from: process.env.MAIL_FROM ?? "Uptime <alerts@localhost>", to, subject, text });
}

async function postJson(url: string, payload: unknown) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Invalid URL");
  await resolvePublic(parsed.hostname);
  const res = await fetch(parsed, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export async function sendToChannel(channel: Pick<AlertChannel, "type" | "config">, e: AlertEvent): Promise<void> {
  const { subject, text, emoji } = formatAlert(e);
  const c = channel.config;
  switch (channel.type) {
    case "email":
      return sendEmail(c.email, subject, text);
    case "telegram": {
      const token = c.botToken || process.env.TELEGRAM_BOT_TOKEN;
      if (!token) throw new Error("No Telegram bot token configured");
      return postJson(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: c.chatId,
        text: `${emoji} ${text}`,
        disable_web_page_preview: true,
      });
    }
    case "slack":
      return postJson(c.webhookUrl, { text: `${emoji} ${text}` });
    case "discord":
      return postJson(c.webhookUrl, { content: `${emoji} ${text}` });
    case "webhook":
      return postJson(c.url, {
        event: e.kind,
        monitor: { id: e.monitorId, name: e.monitorName, target: e.target },
        reason: e.reason ?? null,
        downtimeSeconds: e.downtimeSec ?? null,
        sslDaysLeft: e.daysLeft ?? null,
        message: text,
        timestamp: e.at.toISOString(),
      });
  }
}

/** Sends an event to every channel attached to the monitor. Failures are logged, never thrown. */
export async function notifyMonitor(e: AlertEvent): Promise<void> {
  const channels = await sql<AlertChannel[]>`
    select c.* from alert_channels c
    join monitor_channels mc on mc.channel_id = c.id
    where mc.monitor_id = ${e.monitorId}`;
  const results = await Promise.allSettled(channels.map((ch) => sendToChannel(ch, e)));
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      console.error(`[notify] channel ${channels[i].id} (${channels[i].type}) failed: ${r.reason}`);
    }
  });
}
