"use client";

import Link from "next/link";
import { useActionState } from "react";
import { cancelTotpSetup, confirmTotpSetup } from "@/app/actions/twofactor";
import type { FormState } from "@/app/actions/types";
import { useT } from "./I18nProvider";
import { SubmitButton } from "./SubmitButton";

/** QR code and confirmation; once confirmed, only the recovery codes are shown. */
export function TotpSetup({ qr, secret, doneHref = "/dashboard/settings/2fa" }: { qr: string; secret: string; doneHref?: string }) {
  const { t } = useT();
  const [state, action] = useActionState<FormState, FormData>(confirmTotpSetup, undefined);
  if (state?.codes) {
    return (
      <div className="card">
        <p className="ok-text">{state.ok}</p>
        <pre className="codes">{state.codes.join("\n")}</pre>
        <Link className="button" href={doneHref}>
          {t("twofa.done")}
        </Link>
      </div>
    );
  }
  return (
    <div className="card">
      <p>{t("twofa.scan")}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="qr" src={qr} alt={t("twofa.qrAlt")} />
      <p className="muted small">
        {t("twofa.manual")} <code className="mono">{secret.match(/.{1,4}/g)!.join(" ")}</code>
      </p>
      <form action={action}>
        <p className="muted small">{t("twofa.confirmText")}</p>
        <div className="field">
          <label htmlFor="code">{t("twofa.code")}</label>
          <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} />
        </div>
        {state?.error && <p className="error-text">{state.error}</p>}
        <SubmitButton>{t("twofa.activate")}</SubmitButton>
      </form>
      <form action={cancelTotpSetup} style={{ marginTop: 8 }}>
        <button className="secondary small-btn" type="submit">
          {t("twofa.cancel")}
        </button>
      </form>
    </div>
  );
}
