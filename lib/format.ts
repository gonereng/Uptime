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

export function formatPercent(value: number | null): string {
  if (value === null) return "–";
  if (value >= 100) return "100%";
  return `${Math.floor(value * 1000) / 1000}%`;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: process.env.APP_TIMEZONE ?? "Europe/Berlin",
});

export function formatDate(d: Date | string | null): string {
  if (!d) return "–";
  return dateFmt.format(new Date(d));
}

export function timeAgo(d: Date | string | null): string {
  if (!d) return "never";
  const sec = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (sec < 5) return "just now";
  return `${formatDuration(sec)} ago`;
}
