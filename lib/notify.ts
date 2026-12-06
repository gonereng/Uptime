import { CHANNEL_FIELDS } from "./channels";
import { sql } from "./db";
import { formatDuration } from "./format";
import { translator, type Locale } from "./i18n";
import { sendEmail } from "./mail";
import { resolvePublic } from "./netguard";
import type { AlertChannel, ChannelType } from "./types";

export type AlertEvent = {
  kind: "down" | "up" | "ssl_expiring" | "test";
  monitorId: number;
  monitorName: string;
  target: string;
  reason?: string | null;
  downtimeSec?: number;
  daysLeft?: number;
  at: Date;
  /** one-click acknowledge link (down alerts) */
  ackUrl?: string;
  /** extra line, e.g. the escalation level */
  note?: string;
};

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export function formatAlert(e: AlertEvent, locale: Locale): { subject: string; text: string; emoji: string; link: string } {
  const t = translator(locale);
  const link = `${appUrl()}/dashboard/monitors/${e.monitorId}`;
  const vars = { name: e.monitorName, target: e.target, link };
  switch (e.kind) {
    case "down":
      return {
        emoji: "🔴",
        link,
        subject: t("alert.down.subject", vars),
        text:
          t("alert.down.text", { ...vars, reason: e.reason ?? "?" }) +
          (e.ackUrl ? `\n${t("alert.ackLine", { url: e.ackUrl })}` : "") +
          (e.note ? `\n${e.note}` : ""),
      };
    case "up":
      return {
        emoji: "🟢",
        link,
        subject: t("alert.up.subject", vars),
        text:
          e.downtimeSec !== undefined
            ? t("alert.up.textDuration", { ...vars, duration: formatDuration(e.downtimeSec) })
            : t("alert.up.text", vars),
      };
    case "ssl_expiring":
      return {
        emoji: "🟠",
        link,
        subject: t("alert.ssl.subject", { ...vars, days: e.daysLeft ?? 0 }),
        text: t("alert.ssl.text", { ...vars, days: e.daysLeft ?? 0 }),
      };
    case "test":
      return { emoji: "🔔", link: appUrl(), subject: t("alert.test.subject"), text: t("alert.test.text") };
  }
}

async function send(url: string, init: { method?: string; headers?: Record<string, string>; json?: unknown }) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Invalid URL");
  await resolvePublic(parsed.hostname);
  const res = await fetch(parsed, {
    method: init.method ?? "POST",
    headers: { "content-type": "application/json", ...init.headers },
    body: JSON.stringify(init.json),
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const trimSlash = (s: string) => s.replace(/\/+$/, "");

export async function sendToChannel(channel: Pick<AlertChannel, "type" | "config">, e: AlertEvent, locale: Locale): Promise<void> {
  const { subject, text, emoji, link } = formatAlert(e, locale);
  const c = channel.config;
  const line = `${emoji} ${text}`;
  const severity = e.kind === "down" ? "critical" : e.kind === "ssl_expiring" ? "warning" : "info";
  switch (channel.type) {
    case "email":
      return sendEmail(c.email, subject, text);
    case "telegram": {
      const token = c.botToken || process.env.TELEGRAM_BOT_TOKEN;
      if (!token) throw new Error("No Telegram bot token configured");
      return send(`https://api.telegram.org/bot${token}/sendMessage`, {
        json: { chat_id: c.chatId, text: line, disable_web_page_preview: true },
      });
    }
    case "slack":
    case "mattermost":
    case "googlechat":
      return send(c.webhookUrl, { json: { text: line } });
    case "discord":
      return send(c.webhookUrl, { json: { content: line } });
    case "teams":
      // Teams "Workflows" webhook (the successor of Office 365 connectors) expects an Adaptive Card
      return send(c.webhookUrl, {
        json: {
          type: "message",
          attachments: [
            {
              contentType: "application/vnd.microsoft.card.adaptive",
              content: {
                $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
                type: "AdaptiveCard",
                version: "1.4",
                body: [
                  { type: "TextBlock", text: `${emoji} ${subject}`, weight: "Bolder", size: "Medium", wrap: true },
                  { type: "TextBlock", text, wrap: true },
                ],
                actions: [{ type: "Action.OpenUrl", title: "Details", url: link }],
              },
            },
          ],
        },
      });
    case "ntfy":
      return send(trimSlash(c.server), {
        headers: c.token ? { authorization: `Bearer ${c.token}` } : {},
        json: {
          topic: c.topic,
          title: subject,
          message: text,
          priority: e.kind === "down" ? 5 : e.kind === "ssl_expiring" ? 4 : 3,
          tags: [e.kind === "down" ? "rotating_light" : e.kind === "up" ? "white_check_mark" : "warning"],
          click: link,
        },
      });
    case "pushover":
      return send("https://api.pushover.net/1/messages.json", {
        json: {
          token: c.appToken,
          user: c.userKey,
          title: subject,
          message: text,
          priority: e.kind === "down" ? 1 : 0,
          url: link,
        },
      });
    case "gotify":
      return send(`${trimSlash(c.server)}/message`, {
        headers: { "x-gotify-key": c.token },
        json: { title: subject, message: text, priority: e.kind === "down" ? 8 : 5 },
      });
    case "matrix": {
      const txn = `uptime-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      return send(
        `${trimSlash(c.homeserver)}/_matrix/client/v3/rooms/${encodeURIComponent(c.roomId)}/send/m.room.message/${txn}`,
        { method: "PUT", headers: { authorization: `Bearer ${c.accessToken}` }, json: { msgtype: "m.text", body: line } },
      );
    }
    case "pagerduty": {
      const host = c.region === "us" ? "events.pagerduty.com" : "events.eu.pagerduty.com";
      const dedupKey =
        e.kind === "test" ? `uptime-test-${Date.now()}` : `uptime-${e.kind === "ssl_expiring" ? "ssl" : "monitor"}-${e.monitorId}`;
      return send(`https://${host}/v2/enqueue`, {
        json: {
          routing_key: c.routingKey,
          event_action: e.kind === "up" ? "resolve" : "trigger",
          dedup_key: dedupKey,
          payload: {
            summary: subject,
            source: e.target || "uptime",
            severity,
            timestamp: e.at.toISOString(),
            custom_details: { message: text, reason: e.reason ?? null },
          },
          links: [{ href: link, text: "Details" }],
        },
      });
    }
    case "opsgenie": {
      const base = c.region === "us" ? "https://api.opsgenie.com" : "https://api.eu.opsgenie.com";
      const headers = { authorization: `GenieKey ${c.apiKey}` };
      const alias = e.kind === "ssl_expiring" ? `uptime-ssl-${e.monitorId}` : `uptime-monitor-${e.monitorId}`;
      if (e.kind === "up") {
        return send(`${base}/v2/alerts/${encodeURIComponent(alias)}/close?identifierType=alias`, {
          headers,
          json: { source: "uptime", note: text },
        });
      }
      return send(`${base}/v2/alerts`, {
        headers,
        json: {
          message: subject.slice(0, 130),
          alias: e.kind === "test" ? `uptime-test-${Date.now()}` : alias,
          description: text,
          priority: e.kind === "down" ? "P1" : e.kind === "ssl_expiring" ? "P3" : "P5",
          source: "uptime",
        },
      });
    }
    case "webhook":
      return send(c.url, {
        json: {
          event: e.kind,
          monitor: { id: e.monitorId, name: e.monitorName, target: e.target },
          reason: e.reason ?? null,
          downtimeSeconds: e.downtimeSec ?? null,
          sslDaysLeft: e.daysLeft ?? null,
          message: text,
          url: link,
          timestamp: e.at.toISOString(),
        },
      });
  }
}

/** Sends an event to every channel attached to the monitor, in the org's language. Never throws. */
export async function notifyMonitor(e: AlertEvent): Promise<void> {
  const channels = await sql<(AlertChannel & { language: Locale })[]>`
    select c.*, o.language from alert_channels c
    join monitor_channels mc on mc.channel_id = c.id
    join orgs o on o.id = c.org_id
    where mc.monitor_id = ${e.monitorId}`;
  const results = await Promise.allSettled(channels.map((ch) => sendToChannel(ch, e, ch.language)));
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      console.error(`[notify] channel ${channels[i].id} (${channels[i].type}) failed: ${r.reason}`);
    }
  });
}

export function isChannelType(type: string): type is ChannelType {
  return type in CHANNEL_FIELDS;
}
