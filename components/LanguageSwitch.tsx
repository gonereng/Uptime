import { setLanguage } from "@/app/actions/account";
import { setVisitorLanguage } from "@/app/actions/auth";
import type { Locale } from "@/lib/i18n";

export function LanguageSwitch({ locale, signedIn, next }: { locale: Locale; signedIn: boolean; next?: string }) {
  const other: Locale = locale === "de" ? "en" : "de";
  return (
    <form action={signedIn ? setLanguage : setVisitorLanguage} className="inline-form">
      <input type="hidden" name="lang" value={other} />
      {next && <input type="hidden" name="next" value={next} />}
      <button type="submit" className="secondary small-btn" title={other === "de" ? "Deutsch" : "English"}>
        {other.toUpperCase()}
      </button>
    </form>
  );
}
