import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;

export function mailConfigured() {
  return !!process.env.SMTP_URL;
}

export async function sendEmail(to: string, subject: string, text: string) {
  if (!process.env.SMTP_URL) {
    console.log(`[mail] SMTP_URL not configured. Would send to ${to}: ${subject}\n${text}`);
    return;
  }
  transporter ??= nodemailer.createTransport(process.env.SMTP_URL);
  await transporter.sendMail({ from: process.env.MAIL_FROM ?? "Uptime <alerts@localhost>", to, subject, text });
}
