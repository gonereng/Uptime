import { redirect } from "next/navigation";
import { verifyLogin2fa } from "@/app/actions/twofactor";
import { ActionForm } from "@/components/ActionForm";
import { PublicShell } from "@/components/PublicShell";
import { safeNext } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { getLoginChallenge } from "@/lib/twofactor";

export const dynamic = "force-dynamic";

export default async function Login2faPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const challenge = await getLoginChallenge();
  if (!challenge) redirect("/login?expired=1");
  const { t } = await getT();
  const next = safeNext((await searchParams).next);
  return (
    <PublicShell>
      <h1>{t("twofa.loginTitle")}</h1>
      <ActionForm action={verifyLogin2fa} submitLabel={t("auth.login")}>
        {next && <input type="hidden" name="next" value={next} />}
        <p className="muted small">{t("twofa.loginText", { email: challenge.email })}</p>
        <div className="field">
          <label htmlFor="code">{t("twofa.code")}</label>
          <input id="code" name="code" type="text" inputMode="text" autoComplete="one-time-code" autoFocus required maxLength={20} />
          <div className="hint">{t("twofa.recoveryHint")}</div>
        </div>
      </ActionForm>
    </PublicShell>
  );
}
