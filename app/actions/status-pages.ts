"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { randomToken, requireRole, tooManyAttempts } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isLocale, translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";
import { subscriberPlans } from "@/lib/plans";
import { appUrl } from "@/lib/notify";
import { enqueueEmail } from "@/lib/outbox";
import { publicPageUrl } from "@/lib/statuspages";
import { accentSchema, domainSchema, issueMessage, slugSchema } from "@/lib/validation";
import { guarded } from "./guard";
import type { FormState } from "./types";

const MAX_LOGO_BYTES = 256 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"]; // no SVG: it could carry scripts

const pageSchema = z.object({
  title: z.string().trim().min(1, "err.nameRequired").max(100),
  slug: slugSchema,
  description: z.string().trim().max(2000).optional(),
  monitorIds: z.array(z.coerce.number().int()).default([]),
  customDomain: domainSchema.optional(),
  accentColor: accentSchema.optional(),
});

export async function saveStatusPage(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("editor");
    const { t } = await getT();
    const id = formData.get("id") ? Number(formData.get("id")) : null;
    const parsed = pageSchema.safeParse({
      title: formData.get("title"),
      slug: formData.get("slug"),
      description: formData.get("description") || undefined,
      monitorIds: formData.getAll("monitorIds").map(String),
      customDomain: formData.get("customDomain") || undefined,
      accentColor: formData.get("accentColor") || undefined,
    });
    if (!parsed.success) return { error: issueMessage(t, parsed.error.issues[0].message) };
    const v = parsed.data;
    const language = isLocale(formData.get("language")) ? (formData.get("language") as string) : "de";
    // features the plan doesn't include are switched off
    const flags = {
      hideBranding: ctx.limits.whiteLabel && formData.get("hideBranding") === "on",
      noindex: formData.get("noindex") === "on",
      subscribersEnabled: ctx.limits.subscribers && formData.get("subscribersEnabled") === "on",
      notifyOnDowntime: ctx.limits.subscribers && formData.get("notifyOnDowntime") === "on",
    };
    if (v.customDomain && !ctx.limits.customDomain) return { error: t("billing.featureNotInPlan") };

    const appHost = new URL(appUrl()).hostname;
    if (v.customDomain && v.customDomain === appHost) return { error: t("err.domain") };
    const [taken] = await sql`select id from status_pages where slug = ${v.slug} and id is distinct from ${id}`;
    if (taken) return { error: t("sp.slugTaken") };
    if (v.customDomain) {
      const [domainTaken] = await sql`select id from status_pages where custom_domain = ${v.customDomain} and id is distinct from ${id}`;
      if (domainTaken) return { error: t("sp.domainTaken") };
    }

    let logo: { bytes: Buffer; mime: string } | null = null;
    const file = formData.get("logo");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_LOGO_BYTES) return { error: t("sp.logoTooBig") };
      if (!LOGO_TYPES.includes(file.type)) return { error: t("sp.logoType") };
      logo = { bytes: Buffer.from(await file.arrayBuffer()), mime: file.type };
    }

    const values = {
      slug: v.slug,
      title: v.title,
      description: v.description ?? null,
      language,
      customDomain: v.customDomain ?? null,
      accentColor: v.accentColor ?? null,
      ...flags,
    };
    let pageId: number;
    if (id === null) {
      const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from status_pages where org_id = ${ctx.org.id}`;
      if (count >= ctx.limits.statusPages) return { error: t("sp.limit", { n: ctx.limits.statusPages }) };
      const [row] = await sql<{ id: number }[]>`insert into status_pages ${sql({ ...values, orgId: ctx.org.id })} returning id`;
      pageId = row.id;
      await audit(ctx, "status_page.created", { id: pageId, slug: v.slug });
    } else {
      const rows = await sql`update status_pages set ${sql(values)} where id = ${id} and org_id = ${ctx.org.id} returning id`;
      if (!rows.length) return { error: t("err.notFound") };
      pageId = id;
      await audit(ctx, "status_page.updated", { id, slug: v.slug });
    }
    if (logo) await sql`update status_pages set logo = ${logo.bytes}, logo_mime = ${logo.mime} where id = ${pageId}`;
    if (formData.get("removeLogo") === "on") await sql`update status_pages set logo = null, logo_mime = null where id = ${pageId}`;

    await sql.begin(async (tx) => {
      await tx`delete from status_page_monitors where status_page_id = ${pageId}`;
      for (const [position, monitorId] of v.monitorIds.entries()) {
        await tx`
          insert into status_page_monitors (status_page_id, monitor_id, position)
          select ${pageId}, id, ${position} from monitors where id = ${monitorId} and org_id = ${ctx.org.id}`;
      }
    });
    revalidatePath("/dashboard/status-pages");
    if (id === null) redirect(`/dashboard/status-pages/${pageId}`);
    return { ok: t("common.saved") };
  });
}

export async function deleteStatusPage(formData: FormData) {
  const ctx = await requireRole("editor");
  const [p] = await sql<{ slug: string }[]>`
    delete from status_pages where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning slug`;
  if (p) await audit(ctx, "status_page.deleted", { slug: p.slug });
  revalidatePath("/dashboard/status-pages");
  redirect("/dashboard/status-pages");
}

export async function removeSubscriber(formData: FormData) {
  const ctx = await requireRole("editor");
  await sql`delete from status_page_subscribers s using status_pages p
            where s.id = ${Number(formData.get("id"))} and p.id = s.status_page_id and p.org_id = ${ctx.org.id}`;
  revalidatePath(`/dashboard/status-pages/${Number(formData.get("pageId"))}`);
}

/** Public: subscribe to a status page (double opt-in). */
export async function subscribe(_: FormState, formData: FormData): Promise<FormState> {
  const pageId = Number(formData.get("pageId"));
  const [page] = await sql<{ id: number; title: string; slug: string; customDomain: string | null; language: "de" | "en"; subscribersEnabled: boolean }[]>`
    select p.id, p.title, p.slug, p.custom_domain, p.language, p.subscribers_enabled and o.effective_plan = any(${subscriberPlans()}::text[]) as subscribers_enabled
    from status_pages p join orgs o on o.id = p.org_id where p.id = ${pageId}`;
  if (!page?.subscribersEnabled) return { error: "Not available" };
  const t = translator(page.language);
  const email = z.string().trim().toLowerCase().email().max(254).safeParse(formData.get("email"));
  if (!email.success) return { error: t("err.emailInvalid") };
  if (formData.get("consent") !== "on") return { error: t("sub.consentRequired") };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (tooManyAttempts(`subscribe:${ip}`, 5, 60 * 60_000) || tooManyAttempts(`subscribe:${email.data}`, 3, 60 * 60_000)) {
    return { error: t("auth.tooMany") };
  }
  const [{ count }] = await sql<{ count: number }[]>`
    select count(*)::int as count from status_page_subscribers where status_page_id = ${page.id}`;
  const [existing] = await sql<{ confirmedAt: Date | null; token: string }[]>`
    select confirmed_at, token from status_page_subscribers where status_page_id = ${page.id} and email = ${email.data}`;
  // Same answer whether or not the address is already subscribed (no address enumeration).
  if (!existing) {
    if (count >= limits.subscribersPerPage) return { error: t("sub.full") };
    const token = randomToken(24);
    await sql`insert into status_page_subscribers (status_page_id, email, token) values (${page.id}, ${email.data}, ${token})`;
    await enqueueEmail(
      email.data,
      t("sub.confirmEmail.subject", { title: page.title }),
      t("sub.confirmEmail.body", { title: page.title, link: `${appUrl()}/subscribe/confirm/${token}`, url: publicPageUrl(page) }),
    );
  } else if (!existing.confirmedAt) {
    await enqueueEmail(
      email.data,
      t("sub.confirmEmail.subject", { title: page.title }),
      t("sub.confirmEmail.body", { title: page.title, link: `${appUrl()}/subscribe/confirm/${existing.token}`, url: publicPageUrl(page) }),
    );
  }
  return { ok: t("sub.checkInbox") };
}

export async function unsubscribe(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  await sql`delete from status_page_subscribers where token = ${token}`;
  redirect(`/subscribe/unsubscribe/${encodeURIComponent(token)}?done=1`);
}
