import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { billingEnabled } from "@/lib/plans";

export async function LegalFooter() {
  const { t } = await getT();
  return (
    <footer className="legal-footer">
      <Link href="/impressum">{t("legal.imprint")}</Link>
      <Link href="/datenschutz">{t("legal.privacy")}</Link>
      <Link href="/avv">{t("legal.dpa")}</Link>
      <Link href="/subprocessors">{t("legal.subprocessors")}</Link>
      {billingEnabled() && <Link href={process.env.TERMS_URL || "/agb"}>{t("legal.terms")}</Link>}
      <span className="muted">{t("legal.hostedInGermany")}</span>
    </footer>
  );
}
