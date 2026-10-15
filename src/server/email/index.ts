import "server-only";

import nodemailer from "nodemailer";
import { Resend } from "resend";

// One way to send email (decision G-12): Resend when RESEND_API_KEY is set, otherwise SMTP to the
// local Mailpit container (inbox at http://localhost:8025). Never sends to synthetic learner
// addresses ending in .internal (decision G-09).

export type Email = { to: string; subject: string; text: string; html?: string };

export type SendResult = { sent: true; via: "resend" | "smtp" } | { sent: false; reason: string };

export function isUndeliverable(address: string): boolean {
  return address.trim().toLowerCase().endsWith(".internal");
}

export async function sendEmail(email: Email): Promise<SendResult> {
  if (isUndeliverable(email.to)) {
    return { sent: false, reason: "synthetic .internal address (G-09)" };
  }

  const from = process.env.EMAIL_FROM ?? "School Performance Hub <no-reply@sph.local>";
  const apiKey = process.env.RESEND_API_KEY;

  if (apiKey) {
    const { error } = await new Resend(apiKey).emails.send({
      from,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    if (error) throw new Error(`Resend failed: ${error.message}`);
    return { sent: true, via: "resend" };
  }

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false,
  });
  await transport.sendMail({ from, ...email });
  return { sent: true, via: "smtp" };
}
