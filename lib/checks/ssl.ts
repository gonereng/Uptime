import net from "node:net";
import tls from "node:tls";
import type { Monitor } from "../types";
import { resolvePublic } from "../netguard";
import { elapsed, errorMessage, type CheckResult } from "./types";

export async function checkSsl(m: Monitor): Promise<CheckResult> {
  const start = performance.now();
  const hostname = m.hostname ?? "";
  try {
    const { address } = await resolvePublic(hostname);
    const validTo = await new Promise<Date>((resolve, reject) => {
      const socket = tls.connect({
        host: address,
        port: m.port ?? 443,
        servername: net.isIP(hostname) ? undefined : hostname,
        rejectUnauthorized: true,
      });
      socket.setTimeout(m.timeoutMs);
      socket.once("secureConnect", () => {
        const cert = socket.getPeerCertificate();
        socket.destroy();
        if (!cert?.valid_to) reject(new Error("No certificate presented"));
        else resolve(new Date(cert.valid_to));
      });
      socket.once("timeout", () => {
        socket.destroy();
        reject(new Error(`Timeout after ${m.timeoutMs} ms`));
      });
      socket.once("error", reject);
    });
    const responseMs = elapsed(start);
    if (validTo.getTime() <= Date.now()) {
      return { ok: false, responseMs, sslExpiresAt: validTo, error: "Certificate has expired" };
    }
    return { ok: true, responseMs, sslExpiresAt: validTo };
  } catch (err) {
    return { ok: false, responseMs: null, error: `SSL error: ${errorMessage(err)}` };
  }
}
