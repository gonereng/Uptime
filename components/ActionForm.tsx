"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "./SubmitButton";

/** A form posting to a server action, showing its error/success message. Fields are passed as children. */
export function ActionForm({
  action,
  children,
  submitLabel,
  submitClass,
  className = "card",
  resetOnSuccess = false,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  children: React.ReactNode;
  submitLabel: string;
  submitClass?: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, undefined);
  return (
    <form action={formAction} className={className} key={resetOnSuccess && state?.ok ? JSON.stringify(state) : undefined}>
      {children}
      {state?.error && <p className="error-text">{state.error}</p>}
      {state?.ok && <p className="ok-text">{state.ok}</p>}
      {state?.codes && <pre className="codes">{state.codes.join("\n")}</pre>}
      <SubmitButton className={submitClass}>{submitLabel}</SubmitButton>
    </form>
  );
}
