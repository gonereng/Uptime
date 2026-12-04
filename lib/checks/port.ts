import net from "node:net";
import type { Monitor } from "../types";
import { resolvePublic } from "../netguard";
import { elapsed, errorMessage, type CheckResult } from "./types";

export async function checkPort(m: Monitor): Promise<CheckResult> {
  const start = performance.now();
  try {
    const { address } = await resolvePublic(m.hostname ?? "");
    await new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host: address, port: m.port ?? 0 });
      socket.setTimeout(m.timeoutMs);
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("timeout", () => {
        socket.destroy();
        reject(new Error(`Timeout after ${m.timeoutMs} ms`));
      });
      socket.once("error", reject);
    });
    return { ok: true, responseMs: elapsed(start) };
  } catch (err) {
    return { ok: false, responseMs: null, error: errorMessage(err) };
  }
}
