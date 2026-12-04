import { legal } from "@/lib/legal";
import { getT } from "@/lib/i18n/server";

/** Warning for the operator until the legal texts were configured and reviewed. */
export async function LegalNotice() {
  const { t, locale } = await getT();
  return (
    <>
      {!legal.reviewed && <div className="notice small">{t("legal.templateNotice")}</div>}
      {!legal.configured && <div className="notice small">{t("legal.notConfigured")}</div>}
      {locale === "en" && <p className="muted small">{t("legal.germanOnly")}</p>}
    </>
  );
}

export function Operator() {
  return (
    <p>
      {legal.name || "[LEGAL_NAME]"}
      {(legal.address.length ? legal.address : ["[LEGAL_ADDRESS]"]).map((l) => (
        <span key={l}>
          <br />
          {l}
        </span>
      ))}
      <br />
      E-Mail: {legal.email || "[LEGAL_EMAIL]"}
      {legal.phone && (
        <>
          <br />
          Telefon: {legal.phone}
        </>
      )}
    </p>
  );
}
