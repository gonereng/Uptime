import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { getUser } from "@/lib/auth";

export default async function LoginPage() {
  if (await getUser()) redirect("/dashboard");
  return (
    <main className="narrow">
      <h1>Log in</h1>
      <AuthForm mode="login" />
    </main>
  );
}
