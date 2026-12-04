"use client";

import { useActionState } from "react";
import { subscribe } from "@/app/actions/status-pages";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "./SubmitButton";

export function SubscribeForm({
  pageId,
  labels,
}: {
  pageId: number;
  labels: { title: string; placeholder: string; button: string; consent: string; privacy: string };
}) {
  const [state, action] = useActionState<FormState, FormData>(subscribe, undefined);
  if (state?.ok) return <p className="ok-text">{state.ok}</p>;
  return (
    <form action={action}>
      <input type="hidden" name="pageId" value={pageId} />
      <strong>{labels.title}</strong>
      <div className="row" style={{ marginTop: 8 }}>
        <input type="email" name="email" required placeholder={labels.placeholder} style={{ flex: 1, minWidth: 200 }} />
        <SubmitButton>{labels.button}</SubmitButton>
      </div>
      <label className="checkbox small muted" style={{ marginTop: 8 }}>
        <input type="checkbox" name="consent" required />
        <span>
          {labels.consent} <a href="/datenschutz">{labels.privacy}</a>
        </span>
      </label>
      {state?.error && <p className="error-text">{state.error}</p>}
    </form>
  );
}
