import { Activity, BellRing, Radio, ShieldCheck } from "lucide-react";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { LegalFooter } from "@/components/LegalFooter";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { getUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

function Brand({ name }: { name: string }) {
  return (
    <a href="/" className="brand-link">
      <span className="logo-mark"><Activity size={18} strokeWidth={2.4} aria-hidden /></span>
      {name}
    </a>
  );
}

/**
 * Layout for pages outside the dashboard. Narrow pages (login, sign-up, password reset, invitations)
 * get the split sign-in layout; wide pages (legal texts) a simple header.
 */
export async function PublicShell({ children, next, narrow = true }: { children: React.ReactNode; next?: string; narrow?: boolean }) {
  const { t, locale } = await getT();
  const user = await getUser();
  const name = process.env.APP_NAME ?? "Uptime";
  const controls = (
    <div className="right">
      <ThemeToggle />
      <LanguageSwitch locale={locale} signedIn={!!user} next={next} />
    </div>
  );
  if (!narrow) {
    return (
      <div className="main" style={{ minHeight: "100vh" }}>
        <div className="public-top">
          <Brand name={name} />
          {controls}
        </div>
        <main className="container legal">{children}</main>
        <LegalFooter />
      </div>
    );
  }
  return (
    <div className="auth-split">
      <aside className="auth-art">
        <Brand name={name} />
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="shot" src={`/landing/overview-dark-${locale}.webp`} alt="" width={2880} height={1800} />
          <h2>{t("authArt.title")}</h2>
          <p>{t("authArt.text")}</p>
          <div className="points">
            <span><ShieldCheck size={15} /> {t("authArt.p1")}</span>
            <span><BellRing size={15} /> {t("authArt.p2")}</span>
            <span><Radio size={15} /> {t("authArt.p3")}</span>
          </div>
        </div>
        <div className="foot">© {new Date().getFullYear()} {name}</div>
      </aside>
      <div className="auth-side">
        <div className="public-top" style={{ justifyContent: "flex-end" }}>{controls}</div>
        <main className="narrow">{children}</main>
        <LegalFooter />
      </div>
    </div>
  );
}
