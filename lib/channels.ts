import type { TKey } from "./i18n";
import type { ChannelType } from "./types";

export type ChannelField = {
  name: string;
  label: TKey;
  kind: "email" | "url" | "text" | "secret" | "select";
  required: boolean;
  placeholder?: string;
  options?: { value: string; label: string }[];
  defaultValue?: string;
  hint?: TKey;
  pattern?: RegExp;
};

const webhook = (hint: TKey): ChannelField[] => [
  { name: "webhookUrl", label: "channel.field.webhookUrl", kind: "url", required: true, placeholder: "https://…", hint },
];
const region = (name: string): ChannelField => ({
  name,
  label: "channel.field.region",
  kind: "select",
  required: true,
  defaultValue: "eu",
  options: [
    { value: "eu", label: "EU" },
    { value: "us", label: "US" },
  ],
});

/** Config fields per channel type; drives both the form and the validation. */
export const CHANNEL_FIELDS: Record<ChannelType, ChannelField[]> = {
  email: [{ name: "email", label: "channel.field.email", kind: "email", required: true }],
  telegram: [
    { name: "chatId", label: "channel.field.chatId", kind: "text", required: true, hint: "channel.hint.telegramChat", pattern: /^(-?\d+|@\w+)$/ },
    { name: "botToken", label: "channel.field.botToken", kind: "secret", required: false, hint: "channel.hint.telegramBot" },
  ],
  slack: webhook("channel.hint.slack"),
  discord: webhook("channel.hint.discord"),
  teams: webhook("channel.hint.teams"),
  googlechat: webhook("channel.hint.googlechat"),
  mattermost: webhook("channel.hint.mattermost"),
  ntfy: [
    { name: "server", label: "channel.field.server", kind: "url", required: true, defaultValue: "https://ntfy.sh" },
    { name: "topic", label: "channel.field.topic", kind: "text", required: true, pattern: /^[\w-]{1,64}$/ },
    { name: "token", label: "channel.field.accessToken", kind: "secret", required: false, hint: "channel.hint.optional" },
  ],
  pushover: [
    { name: "userKey", label: "channel.field.userKey", kind: "secret", required: true },
    { name: "appToken", label: "channel.field.appToken", kind: "secret", required: true, hint: "channel.hint.pushover" },
  ],
  gotify: [
    { name: "server", label: "channel.field.server", kind: "url", required: true, placeholder: "https://gotify.example.com" },
    { name: "token", label: "channel.field.appToken", kind: "secret", required: true },
  ],
  matrix: [
    { name: "homeserver", label: "channel.field.homeserver", kind: "url", required: true, defaultValue: "https://matrix.org" },
    { name: "roomId", label: "channel.field.roomId", kind: "text", required: true, placeholder: "!abc123:matrix.org", pattern: /^!.+:.+$/ },
    { name: "accessToken", label: "channel.field.accessToken", kind: "secret", required: true },
  ],
  pagerduty: [
    { name: "routingKey", label: "channel.field.routingKey", kind: "secret", required: true, hint: "channel.hint.pagerduty" },
    region("region"),
  ],
  opsgenie: [
    { name: "apiKey", label: "channel.field.apiKey", kind: "secret", required: true, hint: "channel.hint.opsgenie" },
    region("region"),
  ],
  webhook: [{ name: "url", label: "channel.field.url", kind: "url", required: true, placeholder: "https://…", hint: "channel.hint.webhook" }],
};

/** A short, non-secret description of where a channel delivers to. */
export function describeChannel(type: ChannelType, config: Record<string, string>): string {
  try {
    switch (type) {
      case "email":
        return config.email;
      case "telegram":
        return `chat ${config.chatId}`;
      case "ntfy":
        return `${new URL(config.server).host}/${config.topic}`;
      case "matrix":
        return config.roomId;
      case "pushover":
        return "Pushover";
      case "pagerduty":
      case "opsgenie":
        return `${config.region?.toUpperCase() ?? ""} · …${(config.routingKey ?? config.apiKey ?? "").slice(-4)}`;
      case "webhook":
        return new URL(config.url).host;
      case "gotify":
        return new URL(config.server).host;
      default:
        return new URL(config.webhookUrl).host;
    }
  } catch {
    return "";
  }
}
