import { execFile } from "node:child_process";
import net from "node:net";
import type { Monitor } from "../types";
import { resolvePublic } from "../netguard";
import { errorMessage, type CheckResult } from "./types";

export async function checkPing(m: Monitor): Promise<CheckResult> {
  try {
    const { address } = await resolvePublic(m.hostname ?? "");
    const waitSec = Math.max(1, Math.ceil(m.timeoutMs / 1000));
    const args = ["-n", "-c", "1", "-W", String(waitSec)];
    if (net.isIPv6(address)) args.unshift("-6");
    args.push(address);
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile("ping", args, { timeout: m.timeoutMs + 2000 }, (err, out) => {
        if (err) reject(Object.assign(new Error("No reply (host unreachable or ICMP blocked)"), { cause: err }));
        else resolve(out);
      });
    });
    const time = /time[=<]([\d.]+)\s*ms/.exec(stdout);
    return { ok: true, responseMs: time ? Math.max(1, Math.round(Number(time[1]))) : null };
  } catch (err) {
    return { ok: false, responseMs: null, error: errorMessage(err) };
  }
}
