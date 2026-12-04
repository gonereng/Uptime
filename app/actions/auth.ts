"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, destroySession, hashPassword, tooManyAttempts, verifyPassword } from "@/lib/auth";
import { sql } from "@/lib/db";

export type FormState = { error?: string; ok?: string } | undefined;

const credentials = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

export async function register(_: FormState, formData: FormData): Promise<FormState> {
  if (process.env.ALLOW_SIGNUP === "false") return { error: "Sign-ups are currently closed." };
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;
  const [existing] = await sql`select id from users where email = ${email}`;
  if (existing) return { error: "An account with this email already exists." };
  const [user] = await sql<{ id: number }[]>`
    insert into users (email, password_hash) values (${email}, ${await hashPassword(password)}) returning id`;
  // every new account gets its own email as a default alert channel
  await sql`insert into alert_channels (user_id, type, name, config)
            values (${user.id}, 'email', ${email}, ${sql.json({ email })})`;
  await createSession(user.id);
  redirect("/dashboard");
}

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (tooManyAttempts(`login:${email}`)) return { error: "Too many attempts. Please try again in 15 minutes." };
  const [user] = await sql<{ id: number; passwordHash: string }[]>`
    select id, password_hash from users where email = ${email}`;
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: "Invalid email or password." };
  }
  await createSession(user.id);
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
