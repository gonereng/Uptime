import { redirect } from "next/navigation";
import { logout, resendVerification } from "@/app/actions/auth";
import { ActionForm } from "@/components/ActionForm";
import { PublicShell } from "@/components/PublicShell";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  if (user.emailVerifiedAt) redirect("/dashboard");
  const { t } = await getT();
  const { error } = await searchParams;
  return (
    <PublicShell>
      <h1>{t("verify.title")}</h1>
      {error && <p className="error-text">{t("verify.invalid")}</p>}
      <ActionForm action={resendVerification} submitLabel={t("verify.resend")} submitClass="secondary">
        <p>{t("verify.text", { email: user.email })}</p>
        <p className="muted small">{t("verify.hint")}</p>
      </ActionForm>
      <form action={logout}>
        <button className="secondary small-btn" type="submit">
          {t("verify.otherAccount")}
        </button>
      </form>
    </PublicShell>
  );
}
