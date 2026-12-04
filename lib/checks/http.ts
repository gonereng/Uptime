import http from "node:http";
import https from "node:https";
import type { Monitor } from "../types";
import { guardedLookup, resolvePublic } from "../netguard";
import { statusMatches } from "./status";
import { elapsed, errorMessage, type CheckResult } from "./types";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const USER_AGENT = process.env.CHECK_USER_AGENT ?? "UptimeMonitor/1.0";

type Response = { status: number; location?: string; body: string };

function requestOnce(url: URL, m: Monitor, signal: AbortSignal, readBody: boolean, method: string): Promise<Response> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const headers: Record<string, string> = { "user-agent": USER_AGENT, accept: "*/*", ...m.headers };
    const sendBody = m.body && !["GET", "HEAD"].includes(method);
    const req = lib.request(
      url,
      {
        method,
        headers,
        signal,
        lookup: guardedLookup,
        rejectUnauthorized: !m.ignoreTlsErrors,
        agent: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          if (!readBody) return;
          size += chunk.length;
          if (size <= MAX_BODY_BYTES) chunks.push(chunk);
          else res.destroy();
        });
        const done = () =>
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        res.on("end", done);
        res.on("close", done); // also fires after a deliberate destroy at the size cap
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    if (sendBody) req.write(m.body);
    req.end();
  });
}

export async function checkHttp(m: Monitor): Promise<CheckResult> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), m.timeoutMs);
  const needsBody = m.type === "keyword" && !!m.keyword;
  let method = m.method || "GET";
  try {
    let url = new URL(m.url ?? "");
    let res: Response;
    for (let redirects = 0; ; redirects++) {
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return { ok: false, responseMs: elapsed(start), error: `Unsupported protocol ${url.protocol}` };
      }
      await resolvePublic(url.hostname);
      res = await requestOnce(url, m, controller.signal, needsBody, method);
      const isRedirect = [301, 302, 303, 307, 308].includes(res.status) && res.location;
      if (!isRedirect || !m.followRedirects || redirects >= MAX_REDIRECTS) break;
      url = new URL(res.location!, url);
      if (res.status === 303) method = "GET";
    }
    const responseMs = elapsed(start);

    if (!statusMatches(res.status, m.expectedStatus)) {
      return { ok: false, responseMs, statusCode: res.status, error: `Unexpected status code ${res.status}` };
    }
    if (needsBody) {
      const found = res.body.toLowerCase().includes(m.keyword!.toLowerCase());
      if (m.keywordMode === "present" && !found) {
        return { ok: false, responseMs, statusCode: res.status, error: `Keyword "${m.keyword}" not found` };
      }
      if (m.keywordMode === "absent" && found) {
        return { ok: false, responseMs, statusCode: res.status, error: `Keyword "${m.keyword}" found` };
      }
    }
    return { ok: true, responseMs, statusCode: res.status };
  } catch (err) {
    return { ok: false, responseMs: null, error: controller.signal.aborted ? `Timeout after ${m.timeoutMs} ms` : errorMessage(err) };
  } finally {
    clearTimeout(timer);
  }
}
