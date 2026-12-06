import { z } from "zod";
import { CHANNEL_FIELDS } from "./channels";
import { parseStatusSpec } from "./checks/status";
import type { TFn, TKey } from "./i18n";
import { CHANNEL_TYPES, MONITOR_TYPES, type ChannelType } from "./types";

// Error messages are translation keys; translate them with `issueMessage`.
export function issueMessage(t: TFn, message: string): string {
  const [key, arg] = message.split("|");
  return t(key as TKey, arg ? { n: arg } : undefined);
}

const hostname = z
  .string()
  .trim()
  .min(1, "err.hostnameRequired")
  .max(253)
  .regex(/^(\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+|[0-9a-fA-F:]+)$/, "err.hostnameInvalid");

const httpUrl = z
  .string()
  .trim()
  .url("err.urlInvalid")
  .refine((u) => /^https?:\/\//i.test(u), "err.urlProtocol");

export const monitorSchema = z
  .object({
    name: z.string().trim().min(1, "err.nameRequired").max(100),
    type: z.enum(MONITOR_TYPES),
    url: z.string().optional(),
    hostname: z.string().optional(),
    port: z.coerce.number().int().min(1).max(65535).optional(),
    method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]).default("GET"),
    expectedStatus: z
      .string()
      .trim()
      .default("200-399")
      .refine((s) => parseStatusSpec(s) !== null, "err.statusSpec"),
    keyword: z.string().trim().max(500).optional(),
    keywordMode: z.enum(["present", "absent"]).default("present"),
    headers: z.string().optional(),
    body: z.string().max(10_000).optional(),
    followRedirects: z.boolean().default(true),
    ignoreTlsErrors: z.boolean().default(false),
    timeoutSec: z.coerce.number().int().min(1).max(60).default(10),
    intervalSec: z.coerce.number().int().min(30, "err.minInterval|30").max(86_400), // plan minimum is checked in the action
    heartbeatGraceSec: z.coerce.number().int().min(0).max(86_400).default(60),
    channelIds: z.array(z.coerce.number().int()).default([]),
    escalationPolicyId: z.coerce.number().int().positive().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "http" || v.type === "keyword") {
      const r = httpUrl.safeParse(v.url ?? "");
      if (!r.success) ctx.addIssue({ code: "custom", path: ["url"], message: r.error.issues[0].message });
    }
    if (v.type === "keyword" && !v.keyword) {
      ctx.addIssue({ code: "custom", path: ["keyword"], message: "err.keywordRequired" });
    }
    if (v.type === "ping" || v.type === "port" || v.type === "ssl") {
      const r = hostname.safeParse(v.hostname ?? "");
      if (!r.success) ctx.addIssue({ code: "custom", path: ["hostname"], message: r.error.issues[0].message });
    }
    if (v.type === "port" && !v.port) {
      ctx.addIssue({ code: "custom", path: ["port"], message: "err.portRequired" });
    }
    if (v.headers?.trim()) {
      try {
        parseHeaders(v.headers);
      } catch {
        ctx.addIssue({ code: "custom", path: ["headers"], message: "err.headers" });
      }
    }
  });

export type MonitorInput = z.infer<typeof monitorSchema>;

/** Parses "Name: value" lines into an object. */
export function parseHeaders(text: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const raw of (text ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx <= 0) throw new Error(`Invalid header line: "${line}" (use "Name: value")`);
    const name = line.slice(0, idx).trim();
    if (!/^[A-Za-z0-9-]+$/.test(name)) throw new Error(`Invalid header name: "${name}"`);
    headers[name.toLowerCase()] = line.slice(idx + 1).trim();
  }
  return headers;
}

export function headersToText(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

/** Validates a channel form against CHANNEL_FIELDS. Returns the config or an error key. */
export function parseChannel(
  raw: Record<string, unknown>,
): { ok: true; type: ChannelType; name: string; config: Record<string, string> } | { ok: false; error: string } {
  const type = String(raw.type ?? "");
  if (!(CHANNEL_TYPES as readonly string[]).includes(type)) return { ok: false, error: "err.channelType" };
  const name = String(raw.name ?? "").trim();
  if (!name || name.length > 100) return { ok: false, error: "err.nameRequired" };
  const config: Record<string, string> = {};
  for (const f of CHANNEL_FIELDS[type as ChannelType]) {
    const value = String(raw[f.name] ?? "").trim() || f.defaultValue || "";
    if (!value) {
      if (f.required) return { ok: false, error: "err.fieldRequired" };
      continue;
    }
    if (value.length > 500) return { ok: false, error: "err.tooLong" };
    if (f.kind === "email" && !z.string().email().safeParse(value).success) return { ok: false, error: "err.emailInvalid" };
    if (f.kind === "url") {
      const r = z.string().url().safeParse(value);
      if (!r.success || !value.startsWith("https://")) return { ok: false, error: "err.httpsRequired" };
    }
    if (f.kind === "select" && !f.options!.some((o) => o.value === value)) return { ok: false, error: "err.fieldRequired" };
    if (f.pattern && !f.pattern.test(value)) return { ok: false, error: "err.fieldFormat" };
    config[f.name] = value;
  }
  if (type === "telegram" && !config.botToken && !process.env.TELEGRAM_BOT_TOKEN) return { ok: false, error: "err.fieldRequired" };
  return { ok: true, type: type as ChannelType, name, config };
}

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "err.slug");

export const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/, "err.domain");

export const accentSchema = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "err.color");
