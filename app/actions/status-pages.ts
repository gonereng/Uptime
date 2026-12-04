"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { slugSchema } from "@/lib/validation";

export type StatusPageFormState = { error?: string; ok?: string } | undefined;

const MAX_STATUS_PAGES = Number(process.env.MAX_STATUS_PAGES_PER_USER ?? 3);

const pageSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(100),
  slug: slugSchema,
  description: z.string().trim().max(1000).optional(),
  monitorIds: z.array(z.coerce.number().int()).default([]),
});

export async function saveStatusPage(_: StatusPageFormState, formData: FormData): Promise<StatusPageFormState> {
  const user = await requireUser();
  const id = formData.get("id") ? Number(formData.get("id")) : null;
  const parsed = pageSchema.safeParse({
    title: formData.get("title"),
    slug: formData.get("slug"),
    description: formData.get("description") || undefined,
    monitorIds: formData.getAll("monitorIds").map(String),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const [taken] = await sql`select id from status_pages where slug = ${v.slug} and id is distinct from ${id}`;
  if (taken) return { error: "This slug is already taken." };

  let pageId: number;
  if (id === null) {
    const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from status_pages where user_id = ${user.id}`;
    if (count >= MAX_STATUS_PAGES) return { error: `Your plan allows up to ${MAX_STATUS_PAGES} status pages.` };
    const [row] = await sql<{ id: number }[]>`
      insert into status_pages (user_id, slug, title, description)
      values (${user.id}, ${v.slug}, ${v.title}, ${v.description ?? null}) returning id`;
    pageId = row.id;
  } else {
    const rows = await sql`
      update status_pages set slug = ${v.slug}, title = ${v.title}, description = ${v.description ?? null}
      where id = ${id} and user_id = ${user.id} returning id`;
    if (!rows.length) return { error: "Status page not found." };
    pageId = id;
  }

  await sql.begin(async (tx) => {
    await tx`delete from status_page_monitors where status_page_id = ${pageId}`;
    for (const [position, monitorId] of v.monitorIds.entries()) {
      await tx`
        insert into status_page_monitors (status_page_id, monitor_id, position)
        select ${pageId}, id, ${position} from monitors where id = ${monitorId} and user_id = ${user.id}`;
    }
  });
  revalidatePath("/dashboard/status-pages");
  revalidatePath(`/s/${v.slug}`);
  if (id === null) redirect(`/dashboard/status-pages/${pageId}`);
  return { ok: "Saved." };
}

export async function deleteStatusPage(formData: FormData) {
  const user = await requireUser();
  await sql`delete from status_pages where id = ${Number(formData.get("id"))} and user_id = ${user.id}`;
  revalidatePath("/dashboard/status-pages");
  redirect("/dashboard/status-pages");
}
