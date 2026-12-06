import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { LegalFooter } from "@/components/LegalFooter";
import { OrgSwitcher } from "@/components/OrgSwitcher";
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

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const orgs = await sql<{ id: number; name: string }[]>`
    select o.id, o.name from orgs o join memberships m on m.org_id = o.id where m.user_id = ${ctx.user.id} order by o.name`;
  return (
    <>
      <nav className="nav">
        <Link href="/dashboard" className="brand">
          {process.env.APP_NAME ?? "Uptime"}
        </Link>
        <OrgSwitcher orgs={orgs} current={ctx.org.id} />
        <Link href="/dashboard">{t("nav.monitors")}</Link>
        <Link href="/dashboard/incidents">{t("nav.incidents")}</Link>
        <Link href="/dashboard/oncall">{t("nav.oncall")}</Link>
        <Link href="/dashboard/reports">{t("nav.reports")}</Link>
        <Link href="/dashboard/maintenance">{t("nav.maintenance")}</Link>
        <Link href="/dashboard/status-pages">{t("nav.statusPages")}</Link>
        <Link href="/dashboard/channels">{t("nav.channels")}</Link>
        <Link href="/dashboard/team">{t("nav.team")}</Link>
        {can(ctx, "admin") && <Link href="/dashboard/api">{t("nav.api")}</Link>}
        {can(ctx, "admin") && <Link href="/dashboard/audit">{t("nav.audit")}</Link>}
        {can(ctx, "admin") && billingEnabled() && <Link href="/dashboard/billing">{t("nav.billing")}</Link>}
        <span className="spacer" />
        <Link href="/dashboard/settings" className="muted small">
          {ctx.user.email}
        </Link>
        <LanguageSwitch locale={locale} signedIn />
        <form action={logout} className="inline-form">
          <button className="secondary small-btn" type="submit">
            {t("nav.logout")}
          </button>
        </form>
      </nav>
      {await systemBanner()}
      {await billingBanner(ctx)}
      <main className="container">
        {!can(ctx, "editor") && <div className="card small muted" style={{ marginBottom: 16 }}>{t("role.viewerNotice")}</div>}
        {children}
      </main>
      <LegalFooter />
    </>
  );
}
