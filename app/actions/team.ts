"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { can, createOrg, getCtx, randomToken, requireRole, requireUser, sha256, type Role } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isLocale, translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";
import { cancelSubscriptionNow } from "@/lib/billing";
import { appUrl } from "@/lib/notify";
import { enqueueEmail } from "@/lib/outbox";
import { guarded } from "./guard";
import type { FormState } from "./types";

const INVITE_DAYS = 7;

export async function inviteMember(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("admin");
    const { t } = await getT();
    const email = z.string().trim().toLowerCase().email().safeParse(formData.get("email"));
    if (!email.success) return { error: t("err.emailInvalid") };
    const role = String(formData.get("role"));
    if (!["admin", "editor", "viewer"].includes(role)) return { error: t("err.fieldRequired") };
    const [{ members, invites }] = await sql<{ members: number; invites: number }[]>`
      select (select count(*)::int from memberships where org_id = ${ctx.org.id}) as members,
             (select count(*)::int from invitations where org_id = ${ctx.org.id} and expires_at > now() and email <> ${email.data}) as invites`;
    if (members + invites >= ctx.limits.members) return { error: t("team.limit", { n: ctx.limits.members }) };
    const [already] = await sql`
      select 1 from memberships m join users u on u.id = m.user_id where m.org_id = ${ctx.org.id} and u.email = ${email.data}`;
    if (already) return { error: t("team.alreadyMember") };

    const token = randomToken();
    await sql`
      insert into invitations (org_id, email, role, token_hash, invited_by, expires_at)
      values (${ctx.org.id}, ${email.data}, ${role}, ${sha256(token)}, ${ctx.user.id}, now() + make_interval(days => ${INVITE_DAYS}))
      on conflict (org_id, email) do update set role = excluded.role, token_hash = excluded.token_hash,
        invited_by = excluded.invited_by, expires_at = excluded.expires_at`;
    const mt = translator(ctx.org.language);
    await enqueueEmail(
      email.data,
      mt("team.inviteEmail.subject", { org: ctx.org.name }),
      mt("team.inviteEmail.body", { org: ctx.org.name, inviter: ctx.user.email, link: `${appUrl()}/invite/${token}`, days: INVITE_DAYS }),
    );
    await audit(ctx, "member.invited", { email: email.data, role });
    revalidatePath("/dashboard/team");
    return { ok: t("team.invited", { email: email.data }) };
  });
}

export async function revokeInvite(formData: FormData) {
  const ctx = await requireRole("admin");
  const [inv] = await sql<{ email: string }[]>`
    delete from invitations where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning email`;
  if (inv) await audit(ctx, "member.invite_revoked", { email: inv.email });
  revalidatePath("/dashboard/team");
}

async function ownerCount(orgId: number) {
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from memberships where org_id = ${orgId} and role = 'owner'`;
  return n;
}

export async function changeRole(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("admin");
    const { t } = await getT();
    const userId = Number(formData.get("userId"));
    const role = String(formData.get("role")) as Role;
    if (!["owner", "admin", "editor", "viewer"].includes(role)) return { error: t("err.fieldRequired") };
    const [target] = await sql<{ role: Role; email: string }[]>`
      select m.role, u.email from memberships m join users u on u.id = m.user_id
      where m.org_id = ${ctx.org.id} and m.user_id = ${userId}`;
    if (!target) return { error: t("err.notFound") };
    // only owners can create or change owners
    if ((role === "owner" || target.role === "owner") && !can(ctx, "owner")) return { error: t("err.forbidden") };
    if (target.role === "owner" && role !== "owner" && (await ownerCount(ctx.org.id)) <= 1) {
      return { error: t("team.lastOwner") };
    }
    await sql`update memberships set role = ${role} where org_id = ${ctx.org.id} and user_id = ${userId}`;
    await audit(ctx, "member.role_changed", { email: target.email, from: target.role, to: role });
    revalidatePath("/dashboard/team");
    return { ok: t("common.saved") };
  });
}

export async function removeMember(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await getCtx();
    const { t } = await getT();
    const userId = Number(formData.get("userId"));
    const self = userId === ctx.user.id;
    if (!self && !can(ctx, "admin")) return { error: t("err.forbidden") };
    const [target] = await sql<{ role: Role; email: string }[]>`
      select m.role, u.email from memberships m join users u on u.id = m.user_id
      where m.org_id = ${ctx.org.id} and m.user_id = ${userId}`;
    if (!target) return { error: t("err.notFound") };
    if (target.role === "owner" && !self && !can(ctx, "owner")) return { error: t("err.forbidden") };
    if (target.role === "owner" && (await ownerCount(ctx.org.id)) <= 1) return { error: t("team.lastOwner") };
    await sql`delete from memberships where org_id = ${ctx.org.id} and user_id = ${userId}`;
    await audit(ctx, self ? "member.left" : "member.removed", { email: target.email });
    if (self) {
      await sql`update users set current_org_id = null where id = ${ctx.user.id}`;
      redirect("/dashboard");
    }
    revalidatePath("/dashboard/team");
    return { ok: t("common.saved") };
  });
}

export async function acceptInvite(formData: FormData) {
  const user = await requireUser();
  const token = String(formData.get("token") ?? "");
  const [inv] = await sql<{ id: number; orgId: number; email: string; role: Role }[]>`
    select id, org_id, email, role from invitations where token_hash = ${sha256(token)} and expires_at > now()`;
  if (!inv || inv.email !== user.email) redirect(`/invite/${encodeURIComponent(token)}`);
  await sql.begin(async (tx) => {
    await tx`insert into memberships (org_id, user_id, role) values (${inv.orgId}, ${user.id}, ${inv.role})
             on conflict (org_id, user_id) do nothing`;
    await tx`delete from invitations where id = ${inv.id}`;
    await tx`update users set current_org_id = ${inv.orgId} where id = ${user.id}`;
    // the invitation link was sent to this address, so it is verified
    await tx`update users set email_verified_at = coalesce(email_verified_at, now()) where id = ${user.id}`;
  });
  await audit({ org: { id: inv.orgId }, user }, "member.joined", { email: user.email, role: inv.role });
  redirect("/dashboard");
}

export async function switchOrg(formData: FormData) {
  const user = await requireUser();
  const orgId = Number(formData.get("orgId"));
  const [m] = await sql`select 1 from memberships where org_id = ${orgId} and user_id = ${user.id}`;
  if (m) await sql`update users set current_org_id = ${orgId} where id = ${user.id}`;
  redirect("/dashboard");
}

export async function newOrg(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 100) return { error: t("err.nameRequired") };
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from memberships where user_id = ${user.id} and role = 'owner'`;
  if (n >= limits.orgsPerUser) return { error: t("org.limit", { n: limits.orgsPerUser }) };
  const orgId = await createOrg(user.id, name, user.language);
  await sql`insert into alert_channels (org_id, type, name, config)
            values (${orgId}, 'email', ${user.email}, ${sql.json({ email: user.email })})`;
  redirect("/dashboard");
}

export async function updateOrg(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("admin");
    const { t } = await getT();
    const name = String(formData.get("name") ?? "").trim();
    const language = formData.get("language");
    if (!name || name.length > 100) return { error: t("err.nameRequired") };
    if (!isLocale(language)) return { error: t("err.fieldRequired") };
    await sql`update orgs set name = ${name}, language = ${language} where id = ${ctx.org.id}`;
    await audit(ctx, "org.updated", { name, language });
    revalidatePath("/dashboard", "layout");
    return { ok: t("common.saved") };
  });
}

export async function deleteOrg(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("owner");
    const { t } = await getT();
    if (String(formData.get("confirm") ?? "").trim() !== ctx.org.name) return { error: t("org.deleteConfirmMismatch") };
    try {
      await cancelSubscriptionNow(ctx.org.id);
    } catch (err) {
      console.error("[billing] cancel before delete failed:", err);
      return { error: t("billing.cancelFailed") };
    }
    await sql`delete from orgs where id = ${ctx.org.id}`;
    await sql`update users set current_org_id = null where id = ${ctx.user.id}`;
    redirect("/dashboard");
  });
}
