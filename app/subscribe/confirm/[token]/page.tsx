import { sql } from "@/lib/db";
import { translator } from "@/lib/i18n";
import { publicPageUrl } from "@/lib/statuspages";

export const dynamic = "force-dynamic";

export default async function ConfirmSubscription({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [row] = await sql<{ title: string; slug: string; customDomain: string | null; language: "de" | "en" }[]>`
    update status_page_subscribers s set confirmed_at = coalesce(s.confirmed_at, now())
    from status_pages p where p.id = s.status_page_id and s.token = ${token}
    returning p.title, p.slug, p.custom_domain, p.language`;
  const t = translator(row?.language ?? "de");
  return (
    <main className="narrow">
      <div className="card">
        {row ? (
          <>
            <h1>{t("sub.confirmed")}</h1>
            <p>{t("sub.confirmedText", { title: row.title })}</p>
            <a href={publicPageUrl(row)}>{t("sub.backToPage")}</a>
          </>
        ) : (
          <p>{t("sub.invalidLink")}</p>
        )}
      </div>
    </main>
  );
}
