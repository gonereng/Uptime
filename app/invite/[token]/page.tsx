import Link from "next/link";
import { acceptInvite } from "@/app/actions/team";
import { PublicShell } from "@/components/PublicShell";
import { getUser, sha256 } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getT();
  const [inv] = await sql<{ email: string; role: string; orgName: string }[]>`
    select i.email, i.role, o.name as org_name from invitations i join orgs o on o.id = i.org_id
    where i.token_hash = ${sha256(token)} and i.expires_at > now()`;
  const user = await getUser();
  const here = `/invite/${encodeURIComponent(token)}`;
  return (
    <PublicShell next={here}>
      <h1>{t("invite.title")}</h1>
      {!inv ? (
        <div className="card">{t("invite.invalid")}</div>
      ) : (
        <div className="card">
          <p>{t("invite.text", { org: inv.orgName, role: t(`role.${inv.role as "admin"}`) })}</p>
          {!user ? (
            <div className="row">
              <Link className="button" href={`/register?next=${encodeURIComponent(here)}&email=${encodeURIComponent(inv.email)}`}>
                {t("auth.createAccount")}
              </Link>
              <Link className="button secondary" href={`/login?next=${encodeURIComponent(here)}`}>
                {t("auth.login")}
              </Link>
            </div>
          ) : user.email !== inv.email ? (
            <p className="error-text">{t("invite.wrongUser", { email: inv.email })}</p>
          ) : (
            <form action={acceptInvite}>
              <input type="hidden" name="token" value={token} />
              <button type="submit">{t("invite.accept")}</button>
            </form>
          )}
        </div>
      )}
    </PublicShell>
  );
}
