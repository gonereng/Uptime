import Link from "next/link";
import { getT } from "@/lib/i18n/server";

export async function LegalFooter() {
  const { t } = await getT();
  return (
    <footer className="legal-footer">
      <Link href="/impressum">{t("legal.imprint")}</Link>
      <Link href="/datenschutz">{t("legal.privacy")}</Link>
      <Link href="/avv">{t("legal.dpa")}</Link>
      <Link href="/subprocessors">{t("legal.subprocessors")}</Link>
      <span className="muted">{t("legal.hostedInGermany")}</span>
    </footer>
  );
}
