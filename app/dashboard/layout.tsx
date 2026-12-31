import { LogOut } from "lucide-react";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { LegalFooter } from "@/components/LegalFooter";
import { OrgSwitcher } from "@/components/OrgSwitcher";
import { AppFrame } from "@/components/shell/AppFrame";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { can, getCtx, type Ctx } from "@/lib/auth";
import { billingEnabled, trialDaysLeft, type BillingState } from "@/lib/plans";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

async function systemBanner() {
  const { t } = await getT();
  const rows = await sql<{ key: string; value: { degraded?: boolean }; updatedAt: Date }[]>`
    select key, value, updated_at from system_state where key in ('worker', 'network')`;
  const worker = rows.find((r) => r.key === "worker");
  const network = rows.find((r) => r.key === "network");
  if (!worker || Date.now() - worker.updatedAt.getTime() > 60_000) {
    return <div className="banner down">{t("banner.workerDown")}</div>;
  }
  if (network?.value.degraded) return <div className="banner warn">{t("banner.degraded")}</div>;
  return null;
}

/** Trial ending, failed payment or monitors paused because of the plan. */
async function billingBanner(ctx: Ctx) {
  if (!billingEnabled() || !can(ctx, "admin")) return null;
  const { t } = await getT();
  const [o] = await sql<(BillingState & { pausedByPlan: number })[]>`
    select plan, subscription_status, trial_ends_at,
      (select count(*)::int from monitors where org_id = ${ctx.org.id} and paused_by_plan) as paused_by_plan
    from orgs where id = ${ctx.org.id}`;
  const link = <Link href="/dashboard/billing">{t("billing.choosePlan")}</Link>;
  if (o.subscriptionStatus === "past_due") {
    return <div className="banner down">{t("billing.pastDue")} <Link href="/dashboard/billing">{t("nav.billing")}</Link></div>;
  }
  if (o.pausedByPlan > 0) return <div className="banner warn">{t("billing.pausedCount", { n: o.pausedByPlan })} {link}</div>;
  const left = trialDaysLeft(o);
  if (left !== null && left <= 5) return <div className="banner warn">{t("billing.trialBanner", { n: left })} {link}</div>;
  return null;
}

/** Worker heartbeat and network state for the top bar pill. */
async function health(): Promise<"ok" | "degraded" | "down"> {
  const rows = await sql<{ key: string; value: { degraded?: boolean }; updatedAt: Date }[]>`
    select key, value, updated_at from system_state where key in ('worker', 'network')`;
  const worker = rows.find((r) => r.key === "worker");
  if (!worker || Date.now() - worker.updatedAt.getTime() > 60_000) return "down";
  return rows.find((r) => r.key === "network")?.value.degraded ? "degraded" : "ok";
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const orgs = await sql<{ id: number; name: string }[]>`
    select o.id, o.name from orgs o join memberships m on m.org_id = o.id where m.user_id = ${ctx.user.id} order by o.name`;
  const [{ open }] = await sql<{ open: number }[]>`
    select count(*)::int as open from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${ctx.org.id} and i.resolved_at is null`;
  const state = await health();
  const initials = ctx.user.email.charAt(0).toUpperCase();
  const topRight = (
    <>
      <span className={`health-pill hide-sm ${state === "down" ? "down" : state === "degraded" ? "warn" : ""}`}>
        <span className="dot" />
        {t(`shell.health.${state}`)}
      </span>
      <ThemeToggle />
      <LanguageSwitch locale={locale} signedIn />
      <Link href="/dashboard/settings" className="avatar" title={ctx.user.email} aria-label={t("nav.settings")}>
        {initials}
      </Link>
      <form action={logout} className="inline-form">
        <button className="icon-btn" type="submit" title={t("nav.logout")} aria-label={t("nav.logout")}>
          <LogOut size={17} />
        </button>
      </form>
    </>
  );
  return (
    <AppFrame
      appName={process.env.APP_NAME ?? "Uptime"}
      flags={{ admin: can(ctx, "admin"), billing: billingEnabled(), openIncidents: open }}
      orgSwitcher={<OrgSwitcher orgs={orgs} current={ctx.org.id} />}
      topRight={topRight}
      banners={
        <>
          {await systemBanner()}
          {await billingBanner(ctx)}
        </>
      }
      footer={<LegalFooter />}
    >
      {!can(ctx, "editor") && <div className="viewer-note">{t("role.viewerNotice")}</div>}
      {children}
    </AppFrame>
  );
}
