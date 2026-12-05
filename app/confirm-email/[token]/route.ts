import { sql } from "@/lib/db";
import { appUrl } from "@/lib/notify";
import { consumeUserToken } from "@/lib/tokens";

// Link sent to the new address when a user changes their email.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await consumeUserToken(token, "email_change");
  if (!row) return Response.redirect(`${appUrl()}/dashboard/settings?email=invalid`, 303);
  try {
    await sql.begin(async (tx) => {
      const [old] = await tx<{ email: string }[]>`select email from users where id = ${row.userId} for update`;
      await tx`update users set email = ${row.email}, email_verified_at = now() where id = ${row.userId}`;
      // the email channel created for the user at sign-up follows the address
      await tx`update alert_channels set name = ${row.email}, config = ${tx.json({ email: row.email })}
               where type = 'email' and name = ${old.email} and config->>'email' = ${old.email}
                 and org_id in (select org_id from memberships where user_id = ${row.userId})`;
      await tx`delete from user_tokens where user_id = ${row.userId} and kind in ('verify', 'reset')`;
    });
  } catch {
    // unique violation: the address was taken in the meantime
    return Response.redirect(`${appUrl()}/dashboard/settings?email=taken`, 303);
  }
  return Response.redirect(`${appUrl()}/dashboard/settings?email=changed`, 303);
}
