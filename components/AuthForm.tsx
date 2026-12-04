"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, register, type FormState } from "@/app/actions/auth";
import { SubmitButton } from "./SubmitButton";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [state, action] = useActionState<FormState, FormData>(mode === "login" ? login : register, undefined);
  return (
    <form action={action} className="card">
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "register" ? 10 : undefined}
          required
        />
        {mode === "register" && <div className="hint">At least 10 characters.</div>}
      </div>
      {state?.error && <p className="error-text">{state.error}</p>}
      <div className="row between">
        <SubmitButton>{mode === "login" ? "Log in" : "Create account"}</SubmitButton>
        {mode === "login" ? <Link href="/register">Create an account</Link> : <Link href="/login">I already have an account</Link>}
      </div>
    </form>
  );
}
