import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function StatusPagesPage() {
  const user = await requireUser();
  const pages = await sql<{ id: number; title: string; slug: string; monitors: number }[]>`
    select p.id, p.title, p.slug,
      (select count(*)::int from status_page_monitors spm where spm.status_page_id = p.id) as monitors
    from status_pages p where p.user_id = ${user.id} order by p.title`;
  return (
    <>
      <div className="row between">
        <h1>Status pages</h1>
        <Link className="button" href="/dashboard/status-pages/new">
          + New status page
        </Link>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {pages.length === 0 ? (
          <div className="empty">Share the status of your services with your customers.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Public URL</th>
                <th>Monitors</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/dashboard/status-pages/${p.id}`}>{p.title}</Link>
                  </td>
                  <td>
                    <a href={`/s/${p.slug}`} target="_blank" className="mono">
                      /s/{p.slug}
                    </a>
                  </td>
                  <td>{p.monitors}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
