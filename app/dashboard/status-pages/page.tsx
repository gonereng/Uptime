import Link from "next/link";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { publicPageUrl } from "@/lib/statuspages";

export default async function StatusPagesPage() {
  const ctx = await getCtx();
  const { t } = await getT();
  const pages = await sql<{ id: number; title: string; slug: string; customDomain: string | null; monitors: number; subscribers: number; views: number }[]>`
    select p.id, p.title, p.slug, p.custom_domain,
      (select count(*)::int from status_page_monitors spm where spm.status_page_id = p.id) as monitors,
      (select count(*)::int from status_page_subscribers s where s.status_page_id = p.id and s.confirmed_at is not null) as subscribers,
      (select coalesce(sum(views), 0)::int from status_page_views v where v.status_page_id = p.id and v.day > current_date - 30) as views
    from status_pages p where p.org_id = ${ctx.org.id} order by p.title`;
  return (
    <>
      <div className="row between">
        <h1>{t("nav.statusPages")}</h1>
        {can(ctx, "editor") && (
          <Link className="button" href="/dashboard/status-pages/new">
            + {t("sp.new")}
          </Link>
        )}
      </div>
      <div className="card" style={{ padding: 0 }}>
        {pages.length === 0 ? (
          <div className="empty">{t("sp.empty")}</div>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("sp.title")}</th>
                <th>{t("sp.publicUrl")}</th>
                <th>{t("nav.monitors")}</th>
                <th>{t("sp.subscribers")}</th>
                <th>{t("sp.views30d")}</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/dashboard/status-pages/${p.id}`}>{p.title}</Link>
                  </td>
                  <td>
                    <a href={publicPageUrl(p)} target="_blank" className="mono small">
                      {publicPageUrl(p).replace(/^https?:\/\//, "")}
                    </a>
                  </td>
                  <td>{p.monitors}</td>
                  <td>{p.subscribers}</td>
                  <td>{p.views}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </>
  );
}
