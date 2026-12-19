import sgMail from "@sendgrid/mail";
import { env } from "../../config/env.js";

let configured = false;

function ensureClient() {
  if (configured) return env.sendgrid.configured;
  if (env.sendgrid.apiKey && env.sendgrid.fromEmail) {
    sgMail.setApiKey(env.sendgrid.apiKey);
    configured = true;
    return true;
  }
  return false;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}) {
  if (!ensureClient()) {
    console.warn(
      `[mail] SendGrid not configured — skipping email to ${opts.to}: ${opts.subject}`,
    );
    return { delivered: false as const, reason: "not_configured" as const };
  }

  await sgMail.send({
    to: opts.to,
    from: {
      email: env.sendgrid.fromEmail,
      name: env.sendgrid.fromName,
    },
    subject: opts.subject,
    text: opts.text,
    html: opts.html || opts.text.replace(/\n/g, "<br/>"),
  });

  return { delivered: true as const };
}

export async function sendLoginOtpEmail(to: string, code: string) {
  const subject = "Your Akasavani login code";
  const text = `Your Akasavani login code is ${code}.\n\nIt expires in 10 minutes. If you did not request this, ignore this email.`;
  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#10241f">
      <h2 style="margin:0 0 8px;font-size:22px">Akasavani</h2>
      <p style="margin:0 0 16px;color:#4b635c">Use this code to sign in</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:0 0 16px">${code}</p>
      <p style="margin:0;color:#4b635c;font-size:14px">Expires in 10 minutes. If you did not request this, you can ignore this email.</p>
    </div>
  `;
  return sendEmail({ to, subject, text, html });
}

export async function sendPasswordResetEmail(to: string, code: string) {
  const subject = "Reset your Akasavani password";
  const text = `Your Akasavani password reset code is ${code}.\n\nIt expires in 10 minutes. If you did not ask to reset your password, ignore this email.`;
  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#10241f">
      <h2 style="margin:0 0 8px;font-size:22px">Akasavani</h2>
      <p style="margin:0 0 16px;color:#4b635c">Use this code to reset your password</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:0 0 16px">${code}</p>
      <p style="margin:0;color:#4b635c;font-size:14px">Expires in 10 minutes. If you did not ask for this, you can ignore this email.</p>
    </div>
  `;
  return sendEmail({ to, subject, text, html });
}

export async function sendWelcomeEmail(to: string, name: string) {
  const subject = "Welcome to Akasavani";
  const text = `Hi ${name},\n\nWelcome to Akasavani — your local sky for news, circles, and community.\n\nSign in with this email anytime.`;
  return sendEmail({ to, subject, text });
}
