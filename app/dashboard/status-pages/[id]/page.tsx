import { notFound } from "next/navigation";
import { deleteStatusPage, removeSubscriber, saveStatusPage } from "@/app/actions/status-pages";
import { ActionForm } from "@/components/ActionForm";
import { StatusPageFields } from "@/components/StatusPageFields";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { domainPointsToUs } from "@/lib/dnscheck";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { appUrl } from "@/lib/notify";
import { publicPageUrl } from "@/lib/statuspages";

type Page = {
  id: number;
  title: string;
  slug: string;
  description: string | null;
  language: string;
  customDomain: string | null;
  accentColor: string | null;
  hideBranding: boolean;
  noindex: boolean;
  subscribersEnabled: boolean;
  notifyOnDowntime: boolean;
  hasLogo: boolean;
};

export default async function EditStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [page] = await sql<Page[]>`
    select id, title, slug, description, language, custom_domain, accent_color, hide_branding, noindex,
      subscribers_enabled, notify_on_downtime, logo is not null as has_logo
    from status_pages where id = ${id} and org_id = ${ctx.org.id}`;
  if (!page) notFound();
  const editor = can(ctx, "editor");
  const monitors = await sql<{ id: number; name: string }[]>`select id, name from monitors where org_id = ${ctx.org.id} order by name`;
  const selected = await sql<{ monitorId: number }[]>`
    select monitor_id from status_page_monitors where status_page_id = ${id} order by position`;
  const subscribers = await sql<{ id: number; email: string; confirmedAt: Date | null; createdAt: Date }[]>`
    select id, email, confirmed_at, created_at from status_page_subscribers where status_page_id = ${id} order by created_at desc limit 500`;
  const views = await sql<{ day: Date; views: number }[]>`
    select d::date as day, coalesce(v.views, 0) as views
    from generate_series(current_date - 29, current_date, interval '1 day') d
    left join status_page_views v on v.status_page_id = ${id} and v.day = d::date
    order by d`;
  const appHost = new URL(appUrl()).hostname;
  const dnsOk = page.customDomain ? await domainPointsToUs(page.customDomain, appHost) : null;
  const maxViews = Math.max(1, ...views.map((v) => v.views));
  const totalViews = views.reduce((s, v) => s + v.views, 0);

  return (
    <>
      <div className="row between">
        <h1>{page.title}</h1>
        <div className="row">
          <a className="button secondary" href={publicPageUrl(page)} target="_blank">
            {t("sp.viewPublic")} ↗
          </a>
          {editor && (
            <form action={deleteStatusPage} className="inline-form">
              <input type="hidden" name="id" value={page.id} />
              <button className="danger" type="submit">
                {t("common.delete")}
              </button>
            </form>
          )}
        </div>
      </div>

      {page.customDomain && (
        <div className="card" style={{ marginBottom: 16, borderColor: dnsOk ? "var(--up)" : "var(--warn)" }}>
          <strong>{page.customDomain}</strong>:{" "}
          {dnsOk ? (
            <span className="ok-text">{t("sp.dnsOk")}</span>
          ) : (
            <span style={{ color: "var(--warn)" }}>{t("sp.dnsMissing", { host: appHost })}</span>
          )}
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row between">
          <strong>{t("sp.analytics")}</strong>
          <span className="muted small">{t("sp.viewsTotal", { n: totalViews })}</span>
        </div>
        <div className="bars" style={{ height: 60, alignItems: "flex-end", marginTop: 10 }}>
          {views.map((v) => (
            <span
              key={String(v.day)}
              title={`${String(v.day).slice(0, 10)}: ${v.views}`}
              style={{ background: "var(--accent)", height: `${Math.max(2, (v.views / maxViews) * 100)}%`, opacity: v.views ? 1 : 0.25 }}
            />
          ))}
        </div>
        <p className="muted small">{t("sp.analyticsNote")}</p>
      </div>

      {editor ? (
        <ActionForm action={saveStatusPage} submitLabel={t("common.save")}>
          <StatusPageFields
            t={t}
            appHost={appHost}
            monitors={monitors}
            features={ctx.limits}
            v={{
              id: page.id,
              title: page.title,
              slug: page.slug,
              description: page.description ?? "",
              language: page.language,
              customDomain: page.customDomain ?? "",
              accentColor: page.accentColor ?? "",
              hideBranding: page.hideBranding,
              noindex: page.noindex,
              subscribersEnabled: page.subscribersEnabled,
              notifyOnDowntime: page.notifyOnDowntime,
              hasLogo: page.hasLogo,
              monitorIds: selected.map((s) => s.monitorId),
            }}
          />
        </ActionForm>
      ) : null}

      <h2>
        {t("sp.subscribers")} ({subscribers.filter((s) => s.confirmedAt).length})
      </h2>
      <div className="card" style={{ padding: 0 }}>
        {subscribers.length === 0 ? (
          <div className="empty">{t("sp.noSubscribers")}</div>
        ) : (
          <Table>
            <tbody>
              {subscribers.map((s) => (
                <tr key={s.id}>
                  <td>{s.email}</td>
                  <td className="muted small">
                    {s.confirmedAt ? `${t("sub.confirmed")} ${formatDate(s.confirmedAt, locale)}` : t("sp.unconfirmed")}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {editor && (
                      <form action={removeSubscriber} className="inline-form">
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="pageId" value={page.id} />
                        <button className="danger small-btn" type="submit">
                          {t("common.remove")}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </>
  );
}
