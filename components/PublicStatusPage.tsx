import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { UptimeBars } from "@/components/UptimeBars";
import { I18nProvider } from "@/components/I18nProvider";
import { SubscribeForm } from "@/components/SubscribeForm";
import { sql } from "@/lib/db";
import { plansWith } from "@/lib/plans";
import { formatDate, formatDuration, formatPercent, formatTime } from "@/lib/format";
import { dictionaries, translator, type Locale } from "@/lib/i18n";
import { windowsForPage } from "@/lib/maintenance";
import type { MonitorStatus } from "@/lib/types";
import { dailyBars, incidentsSince, uptimePercent } from "@/lib/uptime";
import { countView } from "@/lib/views";

export type PublicPage = {
  id: number;
  title: string;
  description: string | null;
  language: Locale;
  hideBranding: boolean;
  noindex: boolean;
  accentColor: string | null;
  logoHash: string | null;
  subscribersEnabled: boolean;
};

export async function loadPublicPage(by: { slug: string } | { domain: string }): Promise<PublicPage | undefined> {
  const where = "slug" in by
    ? sql`p.slug = ${by.slug}`
    : sql`p.custom_domain = ${by.domain} and o.effective_plan = any(${plansWith("customDomain")}::text[])`;
  // features the org's plan no longer includes are ignored
  const [page] = await sql<PublicPage[]>`
    select p.id, p.title, p.description, p.language, p.noindex, p.accent_color,
      p.hide_branding and o.effective_plan = any(${plansWith("whiteLabel")}::text[]) as hide_branding,
      p.subscribers_enabled and o.effective_plan = any(${plansWith("subscribers")}::text[]) as subscribers_enabled,
      case when p.logo is null then null else left(md5(p.logo), 10) end as logo_hash
    from status_pages p join orgs o on o.id = p.org_id where ${where}`;
  return page;
}

type StatusIncident = {
  id: number;
  title: string;
  impact: "minor" | "major" | "critical";
  status: "investigating" | "identified" | "monitoring" | "resolved";
  createdAt: Date;
  resolvedAt: Date | null;
};

export async function PublicStatusPage({ page }: { page: PublicPage | undefined }) {
  if (!page) notFound();
  const h = await headers();
  countView(page.id, h.get("user-agent"), h.get("next-router-prefetch") ? "prefetch" : h.get("purpose"));
  const locale = page.language;
  const t = translator(locale);

  // Only names and status are public: targets (URLs, hosts) are never shown.
  const monitors = await sql<{ id: number; name: string; status: MonitorStatus; createdAt: Date }[]>`
    select m.id, m.name, m.status, m.created_at from status_page_monitors spm
    join monitors m on m.id = spm.monitor_id
    where spm.status_page_id = ${page.id}
    order by spm.position, m.name`;
  const incidents = await incidentsSince(
    monitors.map((m) => m.id),
    90,
  );
  const statusIncidents = await sql<StatusIncident[]>`
    select i.id, i.title, i.impact, i.status, i.created_at, i.resolved_at
    from status_incidents i join status_incident_pages sip on sip.incident_id = i.id
    where sip.status_page_id = ${page.id} and (i.resolved_at is null or i.resolved_at > now() - interval '14 days')
    order by i.created_at desc`;
  const updates = statusIncidents.length
    ? await sql<{ incidentId: number; status: StatusIncident["status"]; message: string; createdAt: Date }[]>`
        select incident_id, status, message, created_at from status_incident_updates
        where incident_id in ${sql(statusIncidents.map((i) => i.id))} order by created_at desc`
    : [];
  const windows = await windowsForPage(page.id);

  const active = statusIncidents.filter((i) => !i.resolvedAt);
  const down = monitors.filter((m) => m.status === "down");
  const inMaintenance = monitors.filter((m) => m.status === "maintenance");
  let hero: { cls: string; text: string };
  if (active.some((i) => i.impact === "critical") || (monitors.length > 0 && down.length === monitors.length)) {
    hero = { cls: "down", text: t("public.majorOutage") };
  } else if (down.length || active.length) {
    hero = { cls: "partial", text: down.length ? t(down.length === 1 ? "public.partialOutageOne" : "public.partialOutage", { n: down.length, total: monitors.length }) : t("public.degraded") };
  } else if (inMaintenance.length) {
    hero = { cls: "maintenance", text: t("public.underMaintenance") };
  } else {
    hero = { cls: "up", text: t("public.allOperational") };
  }

  const pastAuto = monitors
    .flatMap((m) => (incidents.get(m.id) ?? []).filter((i) => i.startedAt.getTime() > Date.now() - 14 * 86_400_000).map((i) => ({ ...i, name: m.name })))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
    .slice(0, 10);
  const statusLabel = (s: MonitorStatus) =>
    s === "down" ? t("public.outage") : s === "up" ? t("public.operational") : t(`status.${s}`);
  const recurrenceText = (w: (typeof windows)[number]) =>
    w.recurrence === "none"
      ? `${formatDate(w.startsAt, locale)} – ${formatDate(w.endsAt, locale)}`
      : t(w.recurrence === "daily" ? "mw.everyDay" : "mw.everyWeek", {
          start: formatTime(w.startsAt, locale),
          end: formatTime(w.endsAt, locale),
          day: new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { weekday: "long", timeZone: process.env.APP_TIMEZONE ?? "Europe/Berlin" }).format(w.startsAt),
        });

  const style = page.accentColor ? ({ "--accent": page.accentColor } as React.CSSProperties) : undefined;
  return (
    <I18nProvider locale={locale} dict={dictionaries[locale]}>
      <main className="container" style={{ maxWidth: 820, ...style }} lang={locale}>
        <header style={{ textAlign: "center", margin: "24px 0" }}>
          {page.logoHash && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/status-pages/${page.id}/logo?v=${page.logoHash}`} alt={page.title} style={{ maxHeight: 64, maxWidth: 240 }} />
          )}
          <h1 style={{ marginTop: 12 }}>{page.title}</h1>
          {page.description && <p className="muted prose">{page.description}</p>}
        </header>
        <div className={`status-hero ${hero.cls}`}>{hero.text}</div>

        {active.map((i) => (
          <div key={i.id} className="card" style={{ marginBottom: 16, borderColor: i.impact === "critical" ? "var(--down)" : "var(--warn)" }}>
            <div className="row between">
              <strong>{i.title}</strong>
              <span className={`tag ${i.impact}`}>{t(`incident.impact.${i.impact}`)}</span>
            </div>
            <div className="timeline" style={{ marginTop: 12 }}>
              {updates
                .filter((u) => u.incidentId === i.id)
                .map((u, idx) => (
                  <div key={idx} className="entry">
                    <strong>{t(`incident.status.${u.status}`)}</strong> <span className="muted small">{formatDate(u.createdAt, locale)}</span>
                    <div className="prose">{u.message}</div>
                  </div>
                ))}
            </div>
          </div>
        ))}

        {windows.map((w) => (
          <div key={w.id} className="card" style={{ marginBottom: 16, borderColor: "var(--accent)" }}>
            <div className="row between">
              <strong>
                {w.active ? "🔧 " : "🗓 "}
                {w.title}
              </strong>
              <span className="tag">{w.active ? t("public.maintenanceNow") : t("public.maintenanceScheduled")}</span>
            </div>
            <div className="muted small" style={{ marginTop: 4 }}>
              {recurrenceText(w)}
            </div>
            {w.description && <div className="prose" style={{ marginTop: 8 }}>{w.description}</div>}
          </div>
        ))}

        <div className="card">
          {monitors.length === 0 && <div className="empty">{t("public.noServices")}</div>}
          {monitors.map((m, idx) => {
            const inc = incidents.get(m.id) ?? [];
            return (
              <div key={m.id} style={{ paddingTop: idx ? 16 : 0, marginTop: idx ? 16 : 0, borderTop: idx ? "1px solid var(--border)" : undefined }}>
                <div className="row between" style={{ marginBottom: 8 }}>
                  <strong>{m.name}</strong>
                  <span className={m.status === "down" ? "error-text" : m.status === "up" ? "ok-text" : "muted"}>{statusLabel(m.status)}</span>
                </div>
                <UptimeBars bars={dailyBars(inc, m.createdAt, 90)} />
                <div className="row between small muted" style={{ marginTop: 4 }}>
                  <span>{t("public.daysAgo", { n: 90 })}</span>
                  <span>{t("public.uptime", { pct: formatPercent(uptimePercent(inc, m.createdAt, 90), locale) })}</span>
                  <span>{t("public.today")}</span>
                </div>
              </div>
            );
          })}
        </div>

        <h2>{t("public.pastIncidents")}</h2>
        <div className="card">
          {statusIncidents.filter((i) => i.resolvedAt).length === 0 && pastAuto.length === 0 && (
            <div className="muted">{t("public.noIncidents")}</div>
          )}
          {statusIncidents
            .filter((i) => i.resolvedAt)
            .map((i) => (
              <div key={`s${i.id}`} style={{ marginBottom: 12 }}>
                <strong>{i.title}</strong>{" "}
                <span className="muted small">
                  {formatDate(i.createdAt, locale)} · {t("incident.status.resolved")}
                </span>
                <div className="prose small muted">{updates.find((u) => u.incidentId === i.id)?.message}</div>
              </div>
            ))}
          {pastAuto.map((i) => (
            <div key={`a${i.id}`} style={{ marginBottom: 10 }}>
              <strong>{i.name}</strong>{" "}
              <span className="muted small">
                {formatDate(i.startedAt, locale)} ·{" "}
                {i.resolvedAt
                  ? t("public.resolvedAfter", { duration: formatDuration((i.resolvedAt.getTime() - i.startedAt.getTime()) / 1000) })
                  : t("incident.ongoing")}
              </span>
            </div>
          ))}
        </div>

        {page.subscribersEnabled && (
          <div className="card" style={{ marginTop: 16 }}>
            <SubscribeForm
              pageId={page.id}
              labels={{
                title: t("public.subscribeTitle"),
                placeholder: t("auth.email"),
                button: t("public.subscribe"),
                consent: t("public.subscribeConsent"),
                privacy: t("legal.privacy"),
              }}
            />
          </div>
        )}

        <p className="muted small" style={{ textAlign: "center", marginTop: 32 }}>
          {!page.hideBranding && <>{t("public.poweredBy", { app: process.env.APP_NAME ?? "Uptime" })} · </>}
          {t("public.noCookies")} · <a href="/datenschutz">{t("legal.privacy")}</a>
          {!page.hideBranding && (
            <>
              {" "}
              · <a href="/impressum">{t("legal.imprint")}</a>
            </>
          )}
        </p>
      </main>
    </I18nProvider>
  );
}

export function pageMetadata(page: PublicPage | undefined) {
  if (!page) return { title: "Status" };
  const t = translator(page.language);
  return {
    title: t("public.metaTitle", { title: page.title }),
    robots: page.noindex ? { index: false, follow: false } : undefined,
  };
}
