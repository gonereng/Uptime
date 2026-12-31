import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;

export function mailConfigured() {
  return !!process.env.SMTP_URL;
}

/**
 * Addresses in logs: "a***@example.de" by default, so logs don't collect personal data (GDPR).
 * MAIL_LOG_FULL_ADDRESSES=true logs them in full, e.g. while debugging delivery.
 */
export function logAddress(email: string): string {
  if (process.env.MAIL_LOG_FULL_ADDRESSES === "true") return email;
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

/** SMTP_URL without user and password, for logs. */
export function smtpTarget(url = process.env.SMTP_URL ?? ""): string {
  try {
    const u = new URL(url);
    const secure = u.protocol === "smtps:";
    return `${u.hostname}:${u.port || (secure ? 465 : 587)} (${secure ? "TLS" : "STARTTLS if offered"})`;
  } catch {
    return "invalid SMTP_URL";
  }
}

const transport = () => (transporter ??= nodemailer.createTransport(process.env.SMTP_URL));
const oneLine = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 300);

/** Short description of a failed send: SMTP code and server reply where there is one. */
export function describeMailError(err: unknown): string {
  const e = err as { code?: string; responseCode?: number; response?: string; command?: string; message?: string };
  const parts = [
    e.code && `code=${e.code}`,
    e.responseCode && `smtp=${e.responseCode}`,
    e.command && `command=${e.command}`,
    oneLine(e.response || e.message || err),
  ];
  return parts.filter(Boolean).join(" ");
}

export async function sendEmail(to: string, subject: string, text: string) {
  if (!process.env.SMTP_URL) {
    // the body can contain login links, so it is only printed outside production
    const body = process.env.NODE_ENV === "production" ? "" : `\n${text}`;
    console.log(`[mail] SMTP_URL not configured. Would send to ${logAddress(to)}: ${subject}${body}`);
    return;
  }
  const started = Date.now();
  try {
    const info = await transport().sendMail({ from: process.env.MAIL_FROM ?? "Uptime <alerts@localhost>", to, subject, text });
    const rejected = (info.rejected ?? []).map((r: unknown) => logAddress(String(r)));
    if (rejected.length) {
      // the server accepted the message, but not for this recipient
      throw Object.assign(new Error(`recipient rejected: ${rejected.join(", ")}`), { response: info.response });
    }
    console.log(
      `[mail] sent to ${logAddress(to)} "${oneLine(subject)}" in ${Date.now() - started} ms, id=${info.messageId} (${oneLine(info.response)})`,
    );
  } catch (err) {
    console.error(`[mail] FAILED to ${logAddress(to)} "${oneLine(subject)}" after ${Date.now() - started} ms: ${describeMailError(err)}`);
    throw err;
  }
}

/** Checks the SMTP connection and login once, so a wrong SMTP_URL shows up in the log at startup. */
export async function verifyMail(): Promise<boolean> {
  if (!process.env.SMTP_URL) {
    console.warn("[mail] SMTP_URL not configured: emails are only logged, not sent");
    return false;
  }
  try {
    await transport().verify();
    console.log(`[mail] SMTP connection OK: ${smtpTarget()}, from ${process.env.MAIL_FROM ?? "Uptime <alerts@localhost>"}`);
    return true;
  } catch (err) {
    console.error(`[mail] SMTP connection FAILED: ${smtpTarget()}: ${describeMailError(err)}`);
    return false;
  }
}
