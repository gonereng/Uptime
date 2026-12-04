import { unsubscribe } from "@/app/actions/status-pages";
import { sql } from "@/lib/db";
import { translator } from "@/lib/i18n";

export const dynamic = "force-dynamic";

// Unsubscribing needs a button click (POST) so that mail scanners following links do not unsubscribe people.
export default async function Unsubscribe({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token } = await params;
  const { done } = await searchParams;
  const [row] = await sql<{ title: string; email: string; language: "de" | "en" }[]>`
    select p.title, s.email, p.language from status_page_subscribers s join status_pages p on p.id = s.status_page_id
    where s.token = ${token}`;
  const t = translator(row?.language ?? "de");
  return (
    <main className="narrow">
      <div className="card">
        {done ? (
          <p>{t("sub.unsubscribed")}</p>
        ) : !row ? (
          <p>{t("sub.invalidLink")}</p>
        ) : (
          <form action={unsubscribe}>
            <p>{t("sub.unsubscribeText", { email: row.email, title: row.title })}</p>
            <input type="hidden" name="token" value={token} />
            <button type="submit">{t("sub.unsubscribe")}</button>
          </form>
        )}
      </div>
    </main>
  );
}
