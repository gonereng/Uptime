import type { Locale } from "./i18n";

export const APP_TIMEZONE = process.env.APP_TIMEZONE ?? "Europe/Berlin";

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export function formatPercent(value: number | null, locale: Locale = "en"): string {
  if (value === null) return "–";
  const v = value >= 100 ? 100 : Math.floor(value * 1000) / 1000;
  return `${v.toLocaleString(locale === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: 3 })}%`;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: Locale, opts: Intl.DateTimeFormatOptions, key: string) {
  const k = `${locale}:${key}`;
  if (!fmtCache.has(k)) {
    fmtCache.set(k, new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { timeZone: APP_TIMEZONE, ...opts }));
  }
  return fmtCache.get(k)!;
}

export function formatDate(d: Date | string | null, locale: Locale = "en"): string {
  if (!d) return "–";
  return fmt(locale, { dateStyle: "medium", timeStyle: "short" }, "dt").format(new Date(d));
}

export function formatDay(d: Date | string, locale: Locale = "en"): string {
  return fmt(locale, { dateStyle: "medium" }, "d").format(new Date(d));
}

export function formatTime(d: Date | string, locale: Locale = "en"): string {
  return fmt(locale, { hour: "2-digit", minute: "2-digit" }, "t").format(new Date(d));
}

export function formatMonth(d: Date | string, locale: Locale = "en"): string {
  return fmt(locale, { month: "short", year: "numeric" }, "m").format(new Date(d));
}

/** "datetime-local" input value in the app time zone. */
export function toLocalInput(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: APP_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Parses a "datetime-local" value as a wall-clock time in the app time zone. */
export function fromLocalInput(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // find the offset of the app time zone at that moment (two passes handle DST edges)
  let guess = asUtc;
  for (let i = 0; i < 2; i++) {
    const local = toLocalInput(new Date(guess));
    const [, y, mo, d, h, mi] = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local)!.map(Number);
    guess += asUtc - Date.UTC(y, mo - 1, d, h, mi);
  }
  return new Date(guess);
}

export function timeAgo(d: Date | string | null, locale: Locale = "en"): string {
  if (!d) return locale === "de" ? "nie" : "never";
  const sec = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (sec < 5) return locale === "de" ? "gerade eben" : "just now";
  return locale === "de" ? `vor ${formatDuration(sec)}` : `${formatDuration(sec)} ago`;
}
