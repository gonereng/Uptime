import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { startTotpSetup } from "@/app/actions/twofactor";
import { TotpSetup } from "@/components/TotpSetup";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { openSecret, otpauthUrl } from "@/lib/totp";

export const dynamic = "force-dynamic";

/** Members of an organization that requires 2FA land here until they have set it up. */
export default async function Setup2faPage() {
  const user = await requireUser();
  const { t } = await getT();
  const [u] = await sql<{ totpPendingSecret: string | null }[]>`select totp_pending_secret from users where id = ${user.id}`;
  const [org] = await sql<{ name: string }[]>`
    select o.name from memberships m join orgs o on o.id = m.org_id
    where m.user_id = ${user.id} and o.require_2fa order by (o.id = ${user.currentOrgId}) desc limit 1`;
  // finished, or no longer required: the done link and the redirect lead back to the dashboard
  let setup: React.ReactNode = null;
  if (u.totpPendingSecret) {
    const secret = openSecret(u.totpPendingSecret);
    const qr = await QRCode.toDataURL(otpauthUrl(secret, user.email, process.env.APP_NAME ?? "Uptime"), { margin: 1, width: 200 });
    setup = <TotpSetup qr={qr} secret={secret} doneHref="/dashboard" />;
  } else if (user.totpEnabledAt || !org) {
    redirect("/dashboard");
  }
  return (
    <main className="container narrow" style={{ paddingTop: 48 }}>
      <h1>{t("twofa.title")}</h1>
      <div className="card">
        <p>{t("security.requiredBy", { org: org?.name ?? "" })}</p>
      </div>
      {setup ?? (
        <form action={startTotpSetup}>
          <button type="submit">{t("twofa.setup")}</button>
        </form>
      )}
      <form action={logout} style={{ marginTop: 24 }}>
        <button className="secondary small-btn" type="submit">
          {t("nav.logout")}
        </button>
      </form>
    </main>
  );
}
