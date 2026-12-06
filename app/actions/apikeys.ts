"use server";

import { revalidatePath } from "next/cache";
import { generateApiKey } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { PlanError } from "@/lib/plans";
import { guarded } from "./guard";
import type { FormState } from "./types";

export async function createApiKey(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("admin");
    if (!ctx.limits.enterprise) throw new PlanError();
    const { t } = await getT();
    const name = String(formData.get("name") ?? "").trim().slice(0, 100);
    if (!name) return { error: t("err.nameRequired") };
    const role = formData.get("role") === "editor" ? "editor" : "viewer";
    const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from api_keys where org_id = ${ctx.org.id}`;
    if (count >= 50) return { error: t("api.tooMany") };
    const key = generateApiKey();
    const [row] = await sql<{ id: number }[]>`
      insert into api_keys (org_id, name, token_hash, prefix, role, created_by)
      values (${ctx.org.id}, ${name}, ${key.hash}, ${key.prefix}, ${role}, ${ctx.user.id}) returning id`;
    await audit(ctx, "apikey.created", { id: row.id, name, role });
    revalidatePath("/dashboard/api");
    return { ok: t("api.created"), codes: [key.token] };
  });
}

export async function revokeApiKey(formData: FormData) {
  const ctx = await requireRole("admin");
  const [row] = await sql<{ id: number; name: string }[]>`
    delete from api_keys where id = ${Number(formData.get("id"))} and org_id = ${ctx.org.id} returning id, name`;
  if (row) await audit(ctx, "apikey.revoked", { id: row.id, name: row.name });
  revalidatePath("/dashboard/api");
}
