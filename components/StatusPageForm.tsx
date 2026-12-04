"use client";

import { useActionState } from "react";
import { saveStatusPage, type StatusPageFormState } from "@/app/actions/status-pages";
import { SubmitButton } from "./SubmitButton";

export function StatusPageForm({
  initial,
  monitors,
}: {
  initial: { id?: number; title: string; slug: string; description: string; monitorIds: number[] };
  monitors: { id: number; name: string }[];
}) {
  const [state, action] = useActionState<StatusPageFormState, FormData>(saveStatusPage, undefined);
  return (
    <form action={action} className="card">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" name="title" type="text" defaultValue={initial.title} required />
        </div>
        <div className="field">
          <label htmlFor="slug">URL slug</label>
          <input id="slug" name="slug" type="text" defaultValue={initial.slug} required placeholder="my-company" />
          <div className="hint">The page will be available at /s/your-slug</div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="description">Description (optional)</label>
        <textarea id="description" name="description" defaultValue={initial.description} style={{ fontFamily: "inherit" }} />
      </div>
      <div className="field">
        <label>Monitors shown on this page</label>
        {monitors.length === 0 && <div className="muted small">You have no monitors yet.</div>}
        {monitors.map((m) => (
          <label key={m.id} className="checkbox">
            <input type="checkbox" name="monitorIds" value={m.id} defaultChecked={initial.monitorIds.includes(m.id)} />
            {m.name}
          </label>
        ))}
      </div>
      {state?.error && <p className="error-text">{state.error}</p>}
      {state?.ok && <p className="ok-text">{state.ok}</p>}
      <SubmitButton>{initial.id ? "Save" : "Create status page"}</SubmitButton>
    </form>
  );
}
