import net from "node:net";
import { sql } from "../lib/db";
import { config } from "./config";

/**
 * Detects problems with this server's own network so that a local outage does not
 * page every customer at once. While degraded, monitors are not moved to DOWN.
 */
class NetworkHealth {
  private canaryOk = true;
  private canaryDetail: { target: string; ok: boolean }[] = [];
  private recent = new Map<number, { ok: boolean; at: number }>();
  private lastReported: boolean | null = null;

  record(monitorId: number, ok: boolean) {
    this.recent.set(monitorId, { ok, at: Date.now() });
  }

  private massFailure(): { checked: number; failing: number; degraded: boolean } {
    const cutoff = Date.now() - 2 * 60_000;
    let checked = 0;
    let failing = 0;
    for (const [id, r] of this.recent) {
      if (r.at < cutoff) {
        this.recent.delete(id);
        continue;
      }
      checked++;
      if (!r.ok) failing++;
    }
    const degraded = checked >= config.massFailureMinMonitors && failing / checked >= config.massFailureRatio;
    return { checked, failing, degraded };
  }

  isDegraded(): boolean {
    return !this.canaryOk || this.massFailure().degraded;
  }

  async runCanaries() {
    const results = await Promise.all(config.canaryTargets.map(async (target) => ({ target, ok: await tcpProbe(target) })));
    this.canaryDetail = results;
    const okCount = results.filter((r) => r.ok).length;
    this.canaryOk = results.length === 0 || okCount >= Math.ceil(results.length / 2);
    await this.report();
  }

  async report() {
    const mass = this.massFailure();
    const degraded = !this.canaryOk || mass.degraded;
    if (degraded !== this.lastReported) {
      console.log(
        degraded
          ? `[health] DEGRADED (canaries ok: ${this.canaryOk}, failing ${mass.failing}/${mass.checked}). Down alerts are held back.`
          : "[health] network OK",
      );
      this.lastReported = degraded;
    }
    await sql`
      insert into system_state (key, value, updated_at)
      values ('network', ${sql.json({ ...mass, degraded, canaryOk: this.canaryOk, canaries: this.canaryDetail })}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
}

function tcpProbe(target: string, timeoutMs = 5000): Promise<boolean> {
  const idx = target.lastIndexOf(":");
  const host = target.slice(0, idx);
  const port = Number(target.slice(idx + 1));
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(timeoutMs);
    const finish = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

export const health = new NetworkHealth();
