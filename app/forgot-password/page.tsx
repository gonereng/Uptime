import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/auth";
import { ActionForm } from "@/components/ActionForm";
import { PublicShell } from "@/components/PublicShell";
import { getT } from "@/lib/i18n/server";

export default async function ForgotPasswordPage() {
  const { t } = await getT();
  return (
    <PublicShell next="/forgot-password">
      <h1>{t("reset.title")}</h1>
      <ActionForm action={requestPasswordReset} submitLabel={t("reset.send")}>
        <p className="muted small">{t("reset.intro")}</p>
        <div className="field">
          <label htmlFor="email">{t("auth.email")}</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
        </div>
      </ActionForm>
      <p className="small">
        <Link href="/login">{t("reset.backToLogin")}</Link>
      </p>
    </PublicShell>
  );
}
