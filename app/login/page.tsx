import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { PublicShell } from "@/components/PublicShell";
import { getUser, safeNext } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; deleted?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next) ?? undefined;
  if (await getUser()) redirect(next ?? "/dashboard");
  const { t } = await getT();
  return (
    <PublicShell next={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>
      <h1>{t("auth.loginTitle")}</h1>
      {sp.deleted && <p className="ok-text">{t("account.deleted")}</p>}
      <AuthForm mode="login" next={next} />
    </PublicShell>
  );
}
