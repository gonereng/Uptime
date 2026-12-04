import { LanguageSwitch } from "@/components/LanguageSwitch";
import { LegalFooter } from "@/components/LegalFooter";
import { getUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

/** Layout for pages outside the dashboard (login, invitations, legal pages). */
export async function PublicShell({ children, next, narrow = true }: { children: React.ReactNode; next?: string; narrow?: boolean }) {
  const { locale } = await getT();
  const user = await getUser();
  return (
    <>
      <div className="row between" style={{ padding: "12px 24px" }}>
        <a href="/" className="brand" style={{ fontWeight: 700, color: "var(--text)" }}>
          {process.env.APP_NAME ?? "Uptime"}
        </a>
        <LanguageSwitch locale={locale} signedIn={!!user} next={next} />
      </div>
      <main className={narrow ? "narrow" : "container legal"}>{children}</main>
      <LegalFooter />
    </>
  );
}
