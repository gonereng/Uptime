import { notFound } from "next/navigation";
import { deleteStatusPage } from "@/app/actions/status-pages";
import { StatusPageForm } from "@/components/StatusPageForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function EditStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [page] = await sql<{ id: number; title: string; slug: string; description: string | null }[]>`
    select id, title, slug, description from status_pages where id = ${id} and user_id = ${user.id}`;
  if (!page) notFound();
  const monitors = await sql<{ id: number; name: string }[]>`select id, name from monitors where user_id = ${user.id} order by name`;
  const selected = await sql<{ monitorId: number }[]>`
    select monitor_id from status_page_monitors where status_page_id = ${id} order by position`;
  return (
    <>
      <div className="row between">
        <h1>{page.title}</h1>
        <div className="row">
          <a className="button secondary" href={`/s/${page.slug}`} target="_blank">
            View public page ↗
          </a>
          <form action={deleteStatusPage} className="inline-form">
            <input type="hidden" name="id" value={page.id} />
            <button className="danger" type="submit">
              Delete
            </button>
          </form>
        </div>
      </div>
      <StatusPageForm
        monitors={monitors}
        initial={{
          id: page.id,
          title: page.title,
          slug: page.slug,
          description: page.description ?? "",
          monitorIds: selected.map((s) => s.monitorId),
        }}
      />
    </>
  );
}
