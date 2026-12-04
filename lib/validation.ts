import { z } from "zod";
import { parseStatusSpec } from "./checks/status";
import { CHANNEL_TYPES, MONITOR_TYPES } from "./types";

export const MIN_INTERVAL_SEC = Number(process.env.MIN_INTERVAL_SEC ?? 60);
export const MAX_MONITORS_PER_USER = Number(process.env.MAX_MONITORS_PER_USER ?? 50);

const hostname = z
  .string()
  .trim()
  .min(1, "Hostname is required")
  .max(253)
  .regex(/^(\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+|[0-9a-fA-F:]+)$/, "Invalid hostname or IP address");

const httpUrl = z
  .string()
  .trim()
  .url("Invalid URL")
  .refine((u) => /^https?:\/\//i.test(u), "URL must start with http:// or https://");

export const monitorSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100),
    type: z.enum(MONITOR_TYPES),
    url: z.string().optional(),
    hostname: z.string().optional(),
    port: z.coerce.number().int().min(1).max(65535).optional(),
    method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]).default("GET"),
    expectedStatus: z
      .string()
      .trim()
      .default("200-399")
      .refine((s) => parseStatusSpec(s) !== null, "Expected status must look like 200-299,301"),
    keyword: z.string().trim().max(500).optional(),
    keywordMode: z.enum(["present", "absent"]).default("present"),
    headers: z.string().optional(),
    body: z.string().max(10_000).optional(),
    followRedirects: z.boolean().default(true),
    ignoreTlsErrors: z.boolean().default(false),
    timeoutSec: z.coerce.number().int().min(1).max(60).default(10),
    intervalSec: z.coerce.number().int().min(MIN_INTERVAL_SEC, `Minimum interval is ${MIN_INTERVAL_SEC} seconds`).max(86_400),
    heartbeatGraceSec: z.coerce.number().int().min(0).max(86_400).default(60),
    channelIds: z.array(z.coerce.number().int()).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.type === "http" || v.type === "keyword") {
      const r = httpUrl.safeParse(v.url ?? "");
      if (!r.success) ctx.addIssue({ code: "custom", path: ["url"], message: r.error.issues[0].message });
    }
    if (v.type === "keyword" && !v.keyword) {
      ctx.addIssue({ code: "custom", path: ["keyword"], message: "Keyword is required" });
    }
    if (v.type === "ping" || v.type === "port" || v.type === "ssl") {
      const r = hostname.safeParse(v.hostname ?? "");
      if (!r.success) ctx.addIssue({ code: "custom", path: ["hostname"], message: r.error.issues[0].message });
    }
    if (v.type === "port" && !v.port) {
      ctx.addIssue({ code: "custom", path: ["port"], message: "Port is required" });
    }
    if (v.headers?.trim()) {
      try {
        parseHeaders(v.headers);
      } catch (e) {
        ctx.addIssue({ code: "custom", path: ["headers"], message: (e as Error).message });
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

const webhookUrl = z.string().trim().url("Invalid URL").refine((u) => u.startsWith("https://"), "Must be an https:// URL");

export const channelSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("email"), name: z.string().trim().min(1).max(100), email: z.string().trim().email("Invalid email") }),
  z.object({
    type: z.literal("telegram"),
    name: z.string().trim().min(1).max(100),
    chatId: z.string().trim().regex(/^-?\d+$|^@\w+$/, "Chat ID must be a number or @channelname"),
    botToken: z.string().trim().optional(),
  }),
  z.object({ type: z.literal("slack"), name: z.string().trim().min(1).max(100), webhookUrl }),
  z.object({ type: z.literal("discord"), name: z.string().trim().min(1).max(100), webhookUrl }),
  z.object({ type: z.literal("webhook"), name: z.string().trim().min(1).max(100), url: webhookUrl }),
]);

export const channelTypeSchema = z.enum(CHANNEL_TYPES);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "Slug: 3-50 characters, lowercase letters, numbers and dashes");
