export type CheckResult = {
  ok: boolean;
  responseMs: number | null;
  statusCode?: number | null;
  error?: string | null;
  sslExpiresAt?: Date | null;
};

export function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as NodeJS.ErrnoException).code;
    if (err.name === "AbortError" || code === "ABORT_ERR") return "Timeout";
    if (code === "ENOTFOUND" || code === "EAI_AGAIN") return `DNS lookup failed (${code})`;
    if (code === "ECONNREFUSED") return "Connection refused";
    if (code === "ECONNRESET") return "Connection reset";
    if (code === "ETIMEDOUT") return "Connection timed out";
    if (code === "EHOSTUNREACH" || code === "ENETUNREACH") return "Host unreachable";
    return code && !err.message.includes(code) ? `${err.message} (${code})` : err.message;
  }
  return String(err);
}

export function elapsed(start: number): number {
  return Math.round(performance.now() - start);
}
