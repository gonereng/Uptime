import { sql } from "./db";
import { describeMailError, logAddress, sendEmail } from "./mail";

const MAX_ATTEMPTS = 6;

/** Queues an email; the worker delivers it with retries. */
export async function enqueueEmail(to: string, subject: string, body: string) {
  await sql`insert into email_outbox (to_email, subject, body) values (${to}, ${subject}, ${body})`;
}

export async function enqueueEmails(rows: { to: string; subject: string; body: string }[]) {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).map((r) => ({ toEmail: r.to, subject: r.subject, body: r.body }));
    await sql`insert into email_outbox ${sql(chunk, "toEmail", "subject", "body")}`;
  }
}

/** Sends due emails. Returns how many were attempted. */
export async function processOutbox(batch = 50): Promise<number> {
  const rows = await sql<{ id: number; toEmail: string; subject: string; body: string; attempts: number }[]>`
    update email_outbox set attempts = attempts + 1, send_after = now() + interval '10 minutes'
    where id in (
      select id from email_outbox
      where sent_at is null and send_after <= now() and attempts < ${MAX_ATTEMPTS}
      order by id limit ${batch} for update skip locked)
    returning id, to_email, subject, body, attempts`;
  let sent = 0;
  for (const r of rows) {
    try {
      await sendEmail(r.toEmail, r.subject, r.body);
      await sql`update email_outbox set sent_at = now(), last_error = null where id = ${r.id}`;
      sent++;
    } catch (err) {
      const backoffMin = 2 ** r.attempts;
      await sql`update email_outbox set last_error = ${describeMailError(err).slice(0, 500)},
                  send_after = now() + make_interval(mins => ${backoffMin}) where id = ${r.id}`;
      if (r.attempts >= MAX_ATTEMPTS) {
        console.error(`[outbox] #${r.id} to ${logAddress(r.toEmail)} GAVE UP after ${r.attempts} attempts`);
      } else {
        console.warn(`[outbox] #${r.id} attempt ${r.attempts}/${MAX_ATTEMPTS} failed, retry in ${backoffMin} min`);
      }
    }
  }
  if (rows.length > 1) console.log(`[outbox] batch: ${sent} sent, ${rows.length - sent} failed`);
  // keep the table small
  await sql`delete from email_outbox where sent_at < now() - interval '14 days'`;
  return rows.length;
}
