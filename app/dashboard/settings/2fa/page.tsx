import Link from "next/link";
import QRCode from "qrcode";
import { disableTotp, regenerateRecoveryCodes, startTotpSetup } from "@/app/actions/twofactor";
import { TotpSetup } from "@/components/TotpSetup";
import { ActionForm } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { openSecret, otpauthUrl } from "@/lib/totp";

export const dynamic = "force-dynamic";

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ codesLeft?: string }> }) {
  const user = await requireUser();
  const { t, locale } = await getT();
  const { codesLeft } = await searchParams;
  const [u] = await sql<{ totpEnabledAt: Date | null; totpPendingSecret: string | null; codesLeft: number }[]>`
    select totp_enabled_at, totp_pending_secret,
      (select count(*)::int from recovery_codes where user_id = users.id and used_at is null) as codes_left
    from users where id = ${user.id}`;
  const codeField = (
    <div className="field">
      <label htmlFor="code">{t("twofa.code")}</label>
      <input id="code" name="code" type="text" autoComplete="one-time-code" required maxLength={20} />
    </div>
  );

  let setup: React.ReactNode = null;
  if (!u.totpEnabledAt && u.totpPendingSecret) {
    const secret = openSecret(u.totpPendingSecret);
    const url = otpauthUrl(secret, user.email, process.env.APP_NAME ?? "Uptime");
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 200 });
    setup = <TotpSetup qr={qr} secret={secret} />;
  }

  return (
    <>
      <p className="small">
        <Link href="/dashboard/settings">← {t("settings.title")}</Link>
      </p>
      <h1>{t("twofa.title")}</h1>
      {codesLeft !== undefined && <div className="card error-text" style={{ marginBottom: 16 }}>{t("twofa.fewCodes", { n: Number(codesLeft) })}</div>}
      {u.totpEnabledAt ? (
        <>
          <div className="card">
            <p className="ok-text">{t("twofa.isOn", { date: formatDate(u.totpEnabledAt, locale) })}</p>
            <p className="muted small">{t("twofa.codesLeft", { n: u.codesLeft })}</p>
          </div>
          <h2>{t("twofa.regenerate")}</h2>
          <ActionForm action={regenerateRecoveryCodes} submitLabel={t("twofa.regenerate")} submitClass="secondary">
            <p className="muted small">{t("twofa.regenerateText")}</p>
            {codeField}
          </ActionForm>
          <h2 className="error-text">{t("twofa.disable")}</h2>
          <ActionForm action={disableTotp} submitLabel={t("twofa.disable")} submitClass="danger">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="password">{t("auth.password")}</label>
                <input id="password" name="password" type="password" autoComplete="current-password" required />
              </div>
              {codeField}
            </div>
          </ActionForm>
        </>
      ) : (
        setup ?? (
          <div className="card">
            <p>{t("twofa.intro")}</p>
            <form action={startTotpSetup}>
              <button type="submit">{t("twofa.setup")}</button>
            </form>
          </div>
        )
      )}
    </>
  );
}
