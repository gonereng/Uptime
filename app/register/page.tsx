import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { PublicShell } from "@/components/PublicShell";
import { getUser, safeNext } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next) ?? undefined;
  if (await getUser()) redirect(next ?? "/dashboard");
  const { t } = await getT();
  return (
    <PublicShell next={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>
      <h1>{t("auth.registerTitle")}</h1>
      <p className="muted">{t("auth.registerSubtitle")}</p>
      <AuthForm mode="register" next={next} email={sp.email} />
    </PublicShell>
  );
}
