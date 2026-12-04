"use client";

import { useActionState, useState } from "react";
import { createChannel, testChannel } from "@/app/actions/channels";
import type { FormState } from "@/app/actions/types";
import { CHANNEL_FIELDS } from "@/lib/channels";
import { CHANNEL_TYPE_LABELS, CHANNEL_TYPES, type ChannelType } from "@/lib/types";
import { useT } from "./I18nProvider";
import { SubmitButton } from "./SubmitButton";

export function ChannelForm({ hasDefaultTelegramBot }: { hasDefaultTelegramBot: boolean }) {
  const { t } = useT();
  const [state, action] = useActionState<FormState, FormData>(createChannel, undefined);
  const [type, setType] = useState<ChannelType>("email");
  return (
    <form action={action} className="card" key={state?.ok ? JSON.stringify(state) + type : type}>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="ch-type">{t("channel.type")}</label>
          <select id="ch-type" name="type" value={type} onChange={(e) => setType(e.target.value as ChannelType)}>
            {CHANNEL_TYPES.map((ct) => (
              <option key={ct} value={ct}>
                {CHANNEL_TYPE_LABELS[ct]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ch-name">{t("common.name")}</label>
          <input id="ch-name" name="name" type="text" placeholder={t("channel.namePlaceholder")} required />
        </div>
      </div>
      <div className="form-grid">
        {CHANNEL_FIELDS[type].map((f) => {
          const optionalBot = type === "telegram" && f.name === "botToken" && hasDefaultTelegramBot;
          return (
            <div className="field" key={f.name}>
              <label htmlFor={`ch-${f.name}`}>
                {t(f.label)} {!f.required || optionalBot ? <span className="muted small">({t("common.optional")})</span> : null}
              </label>
              {f.kind === "select" ? (
                <select id={`ch-${f.name}`} name={f.name} defaultValue={f.defaultValue}>
                  {f.options!.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`ch-${f.name}`}
                  name={f.name}
                  type={f.kind === "email" ? "email" : f.kind === "url" ? "url" : f.kind === "secret" ? "password" : "text"}
                  autoComplete="off"
                  required={f.required && !optionalBot}
                  defaultValue={f.defaultValue}
                  placeholder={f.placeholder}
                />
              )}
              {f.hint && <div className="hint">{t(f.hint)}</div>}
            </div>
          );
        })}
      </div>
      {state?.error && <p className="error-text">{state.error}</p>}
      {state?.ok && <p className="ok-text">{state.ok}</p>}
      <SubmitButton>{t("channel.add")}</SubmitButton>
    </form>
  );
}

export function TestChannelButton({ id }: { id: number }) {
  const { t } = useT();
  const [state, action] = useActionState<FormState, FormData>(testChannel, undefined);
  return (
    <form action={action} className="inline-form">
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="secondary small-btn">{t("channel.sendTest")}</SubmitButton>{" "}
      {state?.ok && <span className="ok-text small">{state.ok}</span>}
      {state?.error && <span className="error-text small">{state.error}</span>}
    </form>
  );
}
