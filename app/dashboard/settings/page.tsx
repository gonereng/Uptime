import Link from "next/link";
import { changePassword, deleteAccount, requestEmailChange } from "@/app/actions/account";
import { deleteOrg, newOrg, updateOrg } from "@/app/actions/team";
import { ActionForm } from "@/components/ActionForm";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { can, getCtx } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { sql } from "@/lib/db";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const emailResult = (await searchParams).email;
  const [{ totpEnabledAt }] = await sql<{ totpEnabledAt: Date | null }[]>`select totp_enabled_at from users where id = ${ctx.user.id}`;
  return (
    <>
      <h1>{t("settings.title")}</h1>

      <h2>{t("settings.account")}</h2>
      {emailResult === "changed" && <p className="ok-text">{t("account.emailChanged")}</p>}
      {emailResult === "invalid" && <p className="error-text">{t("reset.invalid")}</p>}
      {emailResult === "taken" && <p className="error-text">{t("auth.emailTaken")}</p>}
      <div className="card">
        <p>
          {t("auth.email")}: <strong>{ctx.user.email}</strong>
        </p>
        <div className="row">
          {t("settings.language")}: <strong>{locale === "de" ? "Deutsch" : "English"}</strong>
          <LanguageSwitch locale={locale} signedIn className="secondary small-btn" />
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <span>
            {t("twofa.title")}:{" "}
            {totpEnabledAt ? <strong className="ok-text">{t("twofa.on")}</strong> : <strong className="muted">{t("twofa.off")}</strong>}
          </span>
          <Link className="button secondary" href="/dashboard/settings/2fa">
            {totpEnabledAt ? t("twofa.manage") : t("twofa.setup")}
          </Link>
        </div>
      </div>

      <ActionForm action={requestEmailChange} submitLabel={t("account.changeEmail")} resetOnSuccess>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="newEmail">{t("account.newEmail")}</label>
            <input id="newEmail" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="field">
            <label htmlFor="emailPassword">{t("settings.currentPassword")}</label>
            <input id="emailPassword" name="password" type="password" autoComplete="current-password" required />
          </div>
        </div>
      </ActionForm>

      <ActionForm action={changePassword} submitLabel={t("settings.changePassword")} resetOnSuccess>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="current">{t("settings.currentPassword")}</label>
            <input id="current" name="current" type="password" autoComplete="current-password" required />
          </div>
          <div className="field">
            <label htmlFor="password">{t("settings.newPassword")}</label>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
          </div>
        </div>
      </ActionForm>

      <h2>{t("settings.organization")}</h2>
      {can(ctx, "admin") ? (
        <ActionForm action={updateOrg} submitLabel={t("common.save")}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">{t("common.name")}</label>
              <input id="name" name="name" type="text" required defaultValue={ctx.org.name} />
            </div>
            <div className="field">
              <label htmlFor="language">{t("settings.alertLanguage")}</label>
              <select id="language" name="language" defaultValue={ctx.org.language}>
                <option value="de">Deutsch</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
        </ActionForm>
      ) : (
        <div className="card">{ctx.org.name}</div>
      )}

      <h2>{t("settings.newOrg")}</h2>
      <ActionForm action={newOrg} submitLabel={t("settings.createOrg")}>
        <p className="muted small">{t("settings.newOrgHint")}</p>
        <div className="field">
          <label htmlFor="orgName">{t("common.name")}</label>
          <input id="orgName" name="name" type="text" required maxLength={100} />
        </div>
      </ActionForm>

      <h2>{t("settings.privacy")}</h2>
      <div className="card">
        <p>{t("settings.exportText")}</p>
        {can(ctx, "admin") && (
          <a className="button secondary" href="/api/export" download>
            {t("settings.exportOrg")}
          </a>
        )}{" "}
        <a className="button secondary" href="/api/export?scope=account" download>
          {t("settings.exportAccount")}
        </a>
      </div>

      {can(ctx, "owner") && (
        <>
          <h2 className="error-text">{t("settings.deleteOrg")}</h2>
          <ActionForm action={deleteOrg} submitLabel={t("settings.deleteOrg")} submitClass="danger">
            <p className="muted small">{t("settings.deleteOrgText", { name: ctx.org.name })}</p>
            <div className="field">
              <input name="confirm" type="text" required placeholder={ctx.org.name} />
            </div>
          </ActionForm>
        </>
      )}

      <h2 className="error-text">{t("settings.deleteAccount")}</h2>
      <ActionForm action={deleteAccount} submitLabel={t("settings.deleteAccount")} submitClass="danger">
        <p className="muted small">{t("settings.deleteAccountText")}</p>
        <div className="field">
          <input name="confirm" type="text" required placeholder={ctx.user.email} />
        </div>
      </ActionForm>
    </>
  );
}
