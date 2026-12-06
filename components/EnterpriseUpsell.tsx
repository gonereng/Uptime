import Link from "next/link";
import type { TFn } from "@/lib/i18n";

export function EnterpriseUpsell({ t }: { t: TFn }) {
  return (
    <div className="card">
      <p>{t("enterprise.upsell")}</p>
      <Link className="button" href="/dashboard/billing">
        {t("billing.choosePlan")}
      </Link>
    </div>
  );
}
