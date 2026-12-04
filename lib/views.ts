import { sql } from "./db";

// Cookieless analytics: we only count page views per day. No IP address, no cookie, no fingerprint.
const BOT_RE = /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|go-http|headless|lighthouse|facebookexternalhit/i;
const pending = new Map<number, number>();
let timer: NodeJS.Timeout | null = null;

async function flush() {
  if (pending.size === 0) return;
  const rows = [...pending.entries()];
  pending.clear();
  for (const [pageId, views] of rows) {
    await sql`
      insert into status_page_views (status_page_id, day, views) values (${pageId}, current_date, ${views})
      on conflict (status_page_id, day) do update set views = status_page_views.views + excluded.views`.catch(() => {});
  }
}

export function countView(pageId: number, userAgent: string | null, purpose: string | null) {
  if (!userAgent || BOT_RE.test(userAgent) || purpose === "prefetch") return;
  pending.set(pageId, (pending.get(pageId) ?? 0) + 1);
  timer ??= setInterval(() => void flush(), 15_000);
}
