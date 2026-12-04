import { verifyEmailToken } from "@/lib/tokens";
import { appUrl } from "@/lib/notify";

// Link from the verification email. Works without being signed in: the token is the proof.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = await verifyEmailToken(token);
  return Response.redirect(`${appUrl()}${ok ? "/dashboard?verified=1" : "/verify-email?error=1"}`, 303);
}
