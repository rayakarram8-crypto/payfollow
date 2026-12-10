import "server-only";
import { serverEnv } from "./env";

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  fromName: string;
  replyTo?: string | null;
  /** Same key => Resend will not send twice (24h window). */
  idempotencyKey: string;
}

export class EmailError extends Error {}

function cleanDisplayName(name: string): string {
  return name.replace(/["<>\r\n]/g, "").trim().slice(0, 70) || "PayFollow";
}

function fromAddress(): string {
  const raw = serverEnv.emailFrom();
  const m = raw.match(/<([^>]+)>/);
  return (m ? m[1] : raw).trim();
}

export async function sendEmail(msg: OutgoingEmail): Promise<{ id: string; dryRun: boolean }> {
  const key = serverEnv.resendApiKey();
  const from = `"${cleanDisplayName(msg.fromName)}" <${fromAddress()}>`;

  if (!key) {
    if (serverEnv.emailDryRun() || process.env.NODE_ENV !== "production") {
      console.info(`[email:dry-run] to=${msg.to} subject="${msg.subject}" key=${msg.idempotencyKey}`);
      return { id: `dry-run-${msg.idempotencyKey}`, dryRun: true };
    }
    throw new EmailError("Email is not configured (RESEND_API_KEY missing).");
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": msg.idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      reply_to: msg.replyTo || undefined,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) {
    throw new EmailError(`Email provider error (${res.status}): ${body.message ?? "unknown error"}`);
  }
  return { id: body.id, dryRun: false };
}
