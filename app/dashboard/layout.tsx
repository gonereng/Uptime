import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

async function systemBanner() {
  const rows = await sql<{ key: string; value: { degraded?: boolean }; updatedAt: Date }[]>`
    select key, value, updated_at from system_state where key in ('worker', 'network')`;
  const worker = rows.find((r) => r.key === "worker");
  const network = rows.find((r) => r.key === "network");
  if (!worker || Date.now() - worker.updatedAt.getTime() > 60_000) {
    return <div className="banner down">The monitoring worker is not running. Checks are paused.</div>;
  }
  if (network?.value.degraded) {
    return (
      <div className="banner warn">
        Our monitoring server has network problems right now. Down alerts are held back until it recovers.
      </div>
    );
  }
  return null;
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <nav className="nav">
        <Link href="/dashboard" className="brand">
          {process.env.APP_NAME ?? "Uptime"}
        </Link>
        <Link href="/dashboard">Monitors</Link>
        <Link href="/dashboard/channels">Alert channels</Link>
        <Link href="/dashboard/status-pages">Status pages</Link>
        <span className="spacer" />
        <span className="muted small">{user.email}</span>
        <form action={logout} className="inline-form">
          <button className="secondary" type="submit">
            Log out
          </button>
        </form>
      </nav>
      {await systemBanner()}
      <main className="container">{children}</main>
    </>
  );
}
