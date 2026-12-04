import Link from "next/link";
import { resetPassword } from "@/app/actions/auth";
import { ActionForm } from "@/components/ActionForm";
import { PublicShell } from "@/components/PublicShell";
import { getT } from "@/lib/i18n/server";
import { peekUserToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getT();
  const row = await peekUserToken(token, "reset");
  return (
    <PublicShell>
      <h1>{t("reset.newTitle")}</h1>
      {!row ? (
        <div className="card">
          <p>{t("reset.invalid")}</p>
          <Link href="/forgot-password">{t("reset.again")}</Link>
        </div>
      ) : (
        <ActionForm action={resetPassword} submitLabel={t("reset.save")}>
          <input type="hidden" name="token" value={token} />
          <p className="muted small">{t("reset.for", { email: row.email })}</p>
          <div className="field">
            <label htmlFor="password">{t("settings.newPassword")}</label>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
            <div className="hint">{t("auth.passwordHint")}</div>
          </div>
          <div className="field">
            <label htmlFor="confirm">{t("reset.confirm")}</label>
            <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
          </div>
        </ActionForm>
      )}
    </PublicShell>
  );
}
