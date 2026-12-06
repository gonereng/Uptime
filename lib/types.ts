export const MONITOR_TYPES = ["http", "keyword", "ping", "port", "ssl", "heartbeat", "external"] as const;
export type MonitorType = (typeof MONITOR_TYPES)[number];
export type MonitorStatus = "pending" | "up" | "down" | "paused" | "maintenance";

export type Monitor = {
  id: number;
  orgId: number;
  name: string;
  type: MonitorType;
  url: string | null;
  hostname: string | null;
  port: number | null;
  method: string;
  expectedStatus: string;
  keyword: string | null;
  keywordMode: "present" | "absent";
  headers: Record<string, string>;
  body: string | null;
  followRedirects: boolean;
  ignoreTlsErrors: boolean;
  timeoutMs: number;
  intervalSec: number;
  heartbeatToken: string | null;
  heartbeatGraceSec: number;
  lastHeartbeatAt: Date | null;
  sslExpiresAt: Date | null;
  sslLastAlertDays: number | null;
  active: boolean;
  activatedAt: Date;
  pausedByPlan: boolean;
  escalationPolicyId: number | null;
  status: MonitorStatus;
  consecutiveFailures: number;
  lastCheckedAt: Date | null;
  nextCheckAt: Date;
  lastError: string | null;
  lastResponseMs: number | null;
  createdAt: Date;
};

export const CHANNEL_TYPES = [
  "email", "telegram", "slack", "discord", "teams", "googlechat", "mattermost",
  "ntfy", "pushover", "gotify", "matrix", "pagerduty", "opsgenie", "webhook",
] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export const CHANNEL_TYPE_LABELS: Record<ChannelType, string> = {
  email: "Email",
  telegram: "Telegram",
  slack: "Slack",
  discord: "Discord",
  teams: "Microsoft Teams",
  googlechat: "Google Chat",
  mattermost: "Mattermost",
  ntfy: "ntfy",
  pushover: "Pushover",
  gotify: "Gotify",
  matrix: "Matrix",
  pagerduty: "PagerDuty",
  opsgenie: "Opsgenie",
  webhook: "Webhook (Zapier, n8n, Make …)",
};

export type AlertChannel = {
  id: number;
  orgId: number;
  type: ChannelType;
  name: string;
  config: Record<string, string>;
  createdAt: Date;
};

export type Incident = {
  id: number;
  monitorId: number;
  startedAt: Date;
  resolvedAt: Date | null;
  cause: string | null;
  rootCause: string | null;
  severity: "critical" | "major" | "minor";
  acknowledgedAt: Date | null;
  acknowledgedBy: number | null;
  assigneeId: number | null;
  summary: string | null;
  impact: string | null;
  resolution: string | null;
  lessons: string | null;
};

export const SEVERITIES = ["critical", "major", "minor"] as const;

export function monitorTarget(m: Pick<Monitor, "type" | "url" | "hostname" | "port" | "heartbeatToken">): string {
  switch (m.type) {
    case "http":
    case "keyword":
      return m.url ?? "";
    case "port":
      return `${m.hostname}:${m.port}`;
    case "ssl":
      return m.port && m.port !== 443 ? `${m.hostname}:${m.port}` : (m.hostname ?? "");
    case "ping":
      return m.hostname ?? "";
    case "heartbeat":
      return "Heartbeat";
    case "external":
      return "Events API";
  }
}
