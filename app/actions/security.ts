"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { PlanError } from "@/lib/plans";
import { guarded } from "./guard";
import type { FormState } from "./types";

export async function saveOrgSecurity(_: FormState, formData: FormData): Promise<FormState> {
  return guarded(async () => {
    const ctx = await requireRole("admin");
    if (!ctx.limits.enterprise) throw new PlanError();
    const { t } = await getT();
    const require2fa = formData.get("require2fa") === "on";
    const retention = Number(formData.get("auditRetentionDays"));
    if (![90, 180, 365, 730, 1095, 0].includes(retention)) return { error: t("err.fixFields") };
    // whoever turns it on must have 2FA themselves, or they would lock themselves out of the dashboard
    if (require2fa && !ctx.user.totpEnabledAt) return { error: t("security.enableOwnFirst") };
    const [before] = await sql<{ require2fa: boolean; auditRetentionDays: number }[]>`
      select require_2fa, audit_retention_days from orgs where id = ${ctx.org.id}`;
    await sql`update orgs set require_2fa = ${require2fa}, audit_retention_days = ${retention} where id = ${ctx.org.id}`;
    if (before.require2fa !== require2fa) await audit(ctx, require2fa ? "security.require2fa.on" : "security.require2fa.off");
    if (before.auditRetentionDays !== retention) await audit(ctx, "security.auditRetention", { days: retention });
    revalidatePath("/dashboard/audit");
    return { ok: t("common.saved") };
  });
}
