import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { getUser } from "@/lib/auth";

export default async function RegisterPage() {
  if (await getUser()) redirect("/dashboard");
  return (
    <main className="narrow">
      <h1>Create your account</h1>
      <p className="muted">Monitoring from Germany. Your data stays in the EU.</p>
      <AuthForm mode="register" />
    </main>
  );
}
