"use client";

import { useActionState, useState } from "react";
import { createChannel, testChannel, type ChannelFormState } from "@/app/actions/channels";
import { CHANNEL_TYPE_LABELS, CHANNEL_TYPES, type ChannelType } from "@/lib/types";
import { SubmitButton } from "./SubmitButton";

export function ChannelForm({ hasDefaultTelegramBot }: { hasDefaultTelegramBot: boolean }) {
  const [state, action] = useActionState<ChannelFormState, FormData>(createChannel, undefined);
  const [type, setType] = useState<ChannelType>("email");
  return (
    <form action={action} className="card" key={state?.ok ? Date.now() : "form"}>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="ch-type">Type</label>
          <select id="ch-type" name="type" value={type} onChange={(e) => setType(e.target.value as ChannelType)}>
            {CHANNEL_TYPES.map((t) => (
              <option key={t} value={t}>
                {CHANNEL_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ch-name">Name</label>
          <input id="ch-name" name="name" type="text" placeholder="e.g. Ops team" required />
        </div>
      </div>
      {type === "email" && (
        <div className="field">
          <label htmlFor="ch-email">Email address</label>
          <input id="ch-email" name="email" type="email" required />
        </div>
      )}
      {type === "telegram" && (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="ch-chat">Chat ID</label>
            <input id="ch-chat" name="chatId" type="text" required />
            <div className="hint">
              {hasDefaultTelegramBot
                ? "Message our bot, then use your chat ID (e.g. from @userinfobot)."
                : "Your chat or group ID (e.g. from @userinfobot)."}
            </div>
          </div>
          <div className="field">
            <label htmlFor="ch-bot">Bot token {hasDefaultTelegramBot && "(optional)"}</label>
            <input id="ch-bot" name="botToken" type="text" required={!hasDefaultTelegramBot} />
            <div className="hint">From @BotFather.{hasDefaultTelegramBot && " Leave empty to use our bot."}</div>
          </div>
        </div>
      )}
      {(type === "slack" || type === "discord") && (
        <div className="field">
          <label htmlFor="ch-hook">Webhook URL</label>
          <input id="ch-hook" name="webhookUrl" type="url" required placeholder="https://…" />
          <div className="hint">
            {type === "slack" ? "Slack → Apps → Incoming Webhooks." : "Discord → Channel settings → Integrations → Webhooks."}
          </div>
        </div>
      )}
      {type === "webhook" && (
        <div className="field">
          <label htmlFor="ch-url">URL</label>
          <input id="ch-url" name="url" type="url" required placeholder="https://…" />
          <div className="hint">We send a JSON POST request on every down, up and SSL warning event.</div>
        </div>
      )}
      {state?.error && <p className="error-text">{state.error}</p>}
      {state?.ok && <p className="ok-text">{state.ok}</p>}
      <SubmitButton>Add channel</SubmitButton>
    </form>
  );
}

export function TestChannelButton({ id }: { id: number }) {
  const [state, action] = useActionState<ChannelFormState, FormData>(testChannel, undefined);
  return (
    <form action={action} className="inline-form">
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="secondary">Send test</SubmitButton>{" "}
      {state?.ok && <span className="ok-text small">{state.ok}</span>}
      {state?.error && <span className="error-text small">{state.error}</span>}
    </form>
  );
}
