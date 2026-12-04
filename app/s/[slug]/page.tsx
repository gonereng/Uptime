import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UptimeBars } from "@/components/UptimeBars";
import { sql } from "@/lib/db";
import { formatDate, formatDuration, formatPercent } from "@/lib/format";
import type { MonitorStatus } from "@/lib/types";
import { dailyBars, incidentsSince, uptimePercent } from "@/lib/uptime";

export const revalidate = 30;

type Page = { id: number; title: string; description: string | null };

async function loadPage(slug: string): Promise<Page | undefined> {
  const [page] = await sql<Page[]>`select id, title, description from status_pages where slug = ${slug}`;
  return page;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = await loadPage((await params).slug);
  return { title: page ? `${page.title} status` : "Status" };
}

export default async function PublicStatusPage({ params }: { params: Promise<{ slug: string }> }) {
  const page = await loadPage((await params).slug);
  if (!page) notFound();
  // Only names and status are public: targets (URLs, hosts) are never shown.
  const monitors = await sql<{ id: number; name: string; status: MonitorStatus; activatedAt: Date }[]>`
    select m.id, m.name, m.status, m.activated_at from status_page_monitors spm
    join monitors m on m.id = spm.monitor_id
    where spm.status_page_id = ${page.id}
    order by spm.position, m.name`;
  const incidents = await incidentsSince(
    monitors.map((m) => m.id),
    90,
  );
  const down = monitors.filter((m) => m.status === "down");
  const recent = monitors
    .flatMap((m) => (incidents.get(m.id) ?? []).map((i) => ({ ...i, name: m.name })))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
    .slice(0, 10);

  return (
    <main className="container" style={{ maxWidth: 800 }}>
      <h1 style={{ textAlign: "center", marginTop: 24 }}>{page.title}</h1>
      {page.description && (
        <p className="muted" style={{ textAlign: "center" }}>
          {page.description}
        </p>
      )}
      <div className={`status-hero ${down.length ? "down" : "up"}`}>
        {down.length === 0
          ? "All systems operational"
          : down.length === monitors.length
            ? "Major outage"
            : `${down.length} of ${monitors.length} services are having problems`}
      </div>

      <div className="card">
        {monitors.length === 0 && <div className="empty">No services on this page yet.</div>}
        {monitors.map((m, idx) => {
          const inc = incidents.get(m.id) ?? [];
          return (
            <div key={m.id} style={{ paddingTop: idx ? 16 : 0, marginTop: idx ? 16 : 0, borderTop: idx ? "1px solid var(--border)" : undefined }}>
              <div className="row between" style={{ marginBottom: 8 }}>
                <strong>{m.name}</strong>
                <span className={m.status === "down" ? "error-text" : m.status === "up" ? "ok-text" : "muted"}>
                  {m.status === "down" ? "Outage" : m.status === "up" ? "Operational" : m.status === "paused" ? "Paused" : "Pending"}
                </span>
              </div>
              <UptimeBars bars={dailyBars(inc, m.activatedAt, 90)} />
              <div className="row between small muted" style={{ marginTop: 4 }}>
                <span>90 days ago</span>
                <span>{formatPercent(uptimePercent(inc, m.activatedAt, 90))} uptime</span>
                <span>Today</span>
              </div>
            </div>
          );
        })}
      </div>

      <h2>Recent incidents</h2>
      <div className="card">
        {recent.length === 0 ? (
          <div className="muted">No incidents in the last 90 days.</div>
        ) : (
          recent.map((i) => (
            <div key={i.id} style={{ marginBottom: 10 }}>
              <strong>{i.name}</strong>{" "}
              <span className="muted small">
                {formatDate(i.startedAt)} ·{" "}
                {i.resolvedAt ? `resolved after ${formatDuration((i.resolvedAt.getTime() - i.startedAt.getTime()) / 1000)}` : "ongoing"}
              </span>
            </div>
          ))
        )}
      </div>
      <p className="muted small" style={{ textAlign: "center", marginTop: 32 }}>
        Powered by {process.env.APP_NAME ?? "Uptime"}
      </p>
    </main>
  );
}
