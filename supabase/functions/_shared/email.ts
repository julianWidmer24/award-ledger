// The one place that talks to an email provider. Swap the body of sendEmail to change provider.
//
// Settings (Edge Function secrets, never VITE_ variables):
//   EMAIL_MODE      "log" prints emails to the function logs instead of sending (development).
//                   Anything else sends for real.
//   RESEND_API_KEY  API key from resend.com (required unless EMAIL_MODE=log).
//   EMAIL_FROM      e.g. "Award Ledger <approvals@your-domain.com>", on a domain verified in Resend.
import type { Email } from './approval-email.ts';

export async function sendEmail(to: string, email: Email, idempotencyKey?: string): Promise<{ mode: 'log' | 'sent'; id?: string }> {
  const mode = Deno.env.get('EMAIL_MODE');
  if (mode === 'log') {
    console.log(JSON.stringify({ email: { to, subject: email.subject, text: email.text } }));
    return { mode: 'log' };
  }
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM');
  if (!key || !from) throw new Error('Email is not set up yet (RESEND_API_KEY and EMAIL_FROM).');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({ from, to: [to], subject: email.subject, html: email.html, text: email.text }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('Resend error', res.status, detail.slice(0, 500));
    throw new Error(`The email service refused the message (${res.status}).`);
  }
  const body = await res.json().catch(() => ({}));
  return { mode: 'sent', id: body.id };
}
