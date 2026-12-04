const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const config = {
  /** Max checks running at the same time. */
  concurrency: num("WORKER_CONCURRENCY", 200),
  /** Failed checks in a row before a monitor is declared DOWN. */
  confirmChecks: num("CONFIRM_CHECKS", 3),
  /** Seconds between retries while a failure is being confirmed. */
  retryIntervalSec: num("RETRY_INTERVAL_SEC", 20),
  /** Raw check results are kept this long; older data only lives in daily_stats. */
  rawRetentionDays: num("RAW_RETENTION_DAYS", 30),
  dailyRetentionDays: num("DAILY_RETENTION_DAYS", 760),
  /** host:port pairs the worker probes to detect problems with its own network. */
  canaryTargets: (process.env.CANARY_TARGETS ?? "1.1.1.1:443,8.8.8.8:443,9.9.9.9:443,www.cloudflare.com:443")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  canaryIntervalSec: num("CANARY_INTERVAL_SEC", 15),
  /** If at least this many monitors were checked recently and this share failed, assume a local problem. */
  massFailureMinMonitors: num("MASS_FAILURE_MIN_MONITORS", 20),
  massFailureRatio: num("MASS_FAILURE_RATIO", 0.5),
  /** Optional external dead-man's-switch URL, pinged every minute (e.g. a healthchecks.io check on another provider). */
  watchdogUrl: process.env.WATCHDOG_URL ?? "",
};
