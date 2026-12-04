import { sql } from "./db";
import { translator, type Locale } from "./i18n";
import { appUrl } from "./notify";
import { enqueueEmails } from "./outbox";
import { subscriberPlans } from "./plans";

export function publicPageUrl(p: { slug: string; customDomain: string | null }) {
  return p.customDomain ? `https://${p.customDomain}` : `${appUrl()}/s/${p.slug}`;
}

type Message = { subject: string; body: string };

/**
 * Queues an email for every confirmed subscriber of the given status pages.
 * `build` is called once per page language. Each subscriber gets one email even if subscribed to several pages.
 */
export async function notifySubscribers(pageIds: number[], build: (locale: Locale, pageTitle: string) => Message) {
  if (pageIds.length === 0) return 0;
  const subs = await sql<{ email: string; token: string; language: Locale; title: string; slug: string; customDomain: string | null }[]>`
    select distinct on (s.email) s.email, s.token, p.language, p.title, p.slug, p.custom_domain
    from status_page_subscribers s join status_pages p on p.id = s.status_page_id
    join orgs o on o.id = p.org_id
    where s.status_page_id in ${sql(pageIds)} and s.confirmed_at is not null and p.subscribers_enabled
      and o.effective_plan = any(${subscriberPlans()}::text[])
    order by s.email, p.id`;
  const rows = subs.map((s) => {
    const t = translator(s.language);
    const msg = build(s.language, s.title);
    return {
      to: s.email,
      subject: msg.subject,
      body: `${msg.body}\n\n${t("sub.email.footer", {
        url: publicPageUrl(s),
        unsubscribe: `${appUrl()}/subscribe/unsubscribe/${s.token}`,
      })}`,
    };
  });
  await enqueueEmails(rows);
  return rows.length;
}

/** For automatic outages: notify subscribers of pages that opted in and show this monitor. */
export async function notifySubscribersOfMonitor(monitorId: number, kind: "down" | "up", monitorName: string) {
  const pages = await sql<{ id: number }[]>`
    select p.id from status_pages p join status_page_monitors spm on spm.status_page_id = p.id
    where spm.monitor_id = ${monitorId} and p.notify_on_downtime and p.subscribers_enabled`;
  await notifySubscribers(
    pages.map((p) => p.id),
    (locale, title) => {
      const t = translator(locale);
      return kind === "down"
        ? { subject: t("sub.email.downSubject", { title, name: monitorName }), body: t("sub.email.downBody", { name: monitorName }) }
        : { subject: t("sub.email.upSubject", { title, name: monitorName }), body: t("sub.email.upBody", { name: monitorName }) };
    },
  );
}
