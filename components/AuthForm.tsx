"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { login, register } from "@/app/actions/auth";
import type { FormState } from "@/app/actions/types";
import { useT } from "./I18nProvider";
import { SubmitButton } from "./SubmitButton";

export function AuthForm({ mode, next, email }: { mode: "login" | "register"; next?: string; email?: string }) {
  const { t } = useT();
  const [state, action] = useActionState<FormState, FormData>(mode === "login" ? login : register, undefined);
  // controlled, so the address survives React resetting the form after a failed attempt
  const [emailValue, setEmailValue] = useState(email ?? "");
  const qs = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <form action={action} className="card">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="field">
        <label htmlFor="email">{t("auth.email")}</label>
        <input id="email" name="email" type="email" autoComplete="email" value={emailValue} onChange={(e) => setEmailValue(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="password">{t("auth.password")}</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "register" ? 10 : undefined}
          required
        />
        {mode === "register" && <div className="hint">{t("auth.passwordHint")}</div>}
        {mode === "login" && (
          <div className="hint">
            <Link href="/forgot-password">{t("auth.forgot")}</Link>
          </div>
        )}
      </div>
      {mode === "register" && !next?.startsWith("/invite/") && (
        <div className="field">
          <label htmlFor="orgName">{t("auth.orgName")}</label>
          <input id="orgName" name="orgName" type="text" maxLength={100} />
          <div className="hint">{t("auth.orgNameHint")}</div>
        </div>
      )}
      {mode === "register" && (
        <div className="field">
          <label className="checkbox">
            <input type="checkbox" name="acceptTerms" required />
            <span>
              {t("auth.acceptPrefix")} <Link href="/datenschutz">{t("legal.privacy")}</Link> {t("auth.acceptAnd")}{" "}
              <Link href="/avv">{t("legal.dpa")}</Link>.
            </span>
          </label>
        </div>
      )}
      {state?.error && <p className="error-text">{state.error}</p>}
      <div className="row between">
        <SubmitButton>{mode === "login" ? t("auth.login") : t("auth.createAccount")}</SubmitButton>
        {mode === "login" ? (
          <Link href={`/register${qs}`}>{t("auth.toRegister")}</Link>
        ) : (
          <Link href={`/login${qs}`}>{t("auth.toLogin")}</Link>
        )}
      </div>
    </form>
  );
}
