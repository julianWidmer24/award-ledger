// Request handler for the `approvals` Edge Function (index.ts serves it).
// Sends approval emails for a signed-in participant.
//
// POST { action: 'send-entries', entry_ids: string[], emails?: { [activityId]: string } }
// POST { action: 'send-goal', goal_id: string, advisor_email?: string }
// POST { action: 'resend', request_id: string }
//
// All the rules (ownership, statuses, own-email check, rate limits, tokens) live in the database
// functions in supabase/migrations/2026-12-26-2-approvals.sql; this function authenticates the
// caller, sends the email, and records whether it went out. If an email fails, the request is
// marked failed and the entries stay as they were.
//
// Secrets: APP_URL (e.g. https://award-ledger.vercel.app), EMAIL_MODE / RESEND_API_KEY / EMAIL_FROM
// (see ../_shared/email.ts). SUPABASE_URL and the secret key are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { buildApprovalEmail, isEmail, type EmailItem } from '../_shared/approval-email.ts';
import { sendEmail } from '../_shared/email.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
// Prefer the new secret key; fall back to the legacy service_role key.
const SECRET_KEY = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default as string | undefined; } catch { return undefined; }
})() ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/+$/, '');

const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders });

class UserError extends Error {}

interface Created {
  participant: string;
  kind: 'entries' | 'goal';
  requests: { request_id: string; token_id: string; token: string; approver_email: string; approver_name: string | null; items: EmailItem[] }[];
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new UserError(error.message);
  return data as T;
}

const linkFor = (token: string) => `${APP_URL}/#/approve/${token}`;
const expiry = () => new Date(Date.now() + 30 * 86400000);

/** Email each new request; mark it sent, or failed if the email did not go out. */
async function deliver(created: Created) {
  const sent: { approver_email: string; items: number }[] = [];
  const failed: { approver_email: string; error: string }[] = [];
  for (const r of created.requests) {
    try {
      const email = buildApprovalEmail({ participant: created.participant, approverName: r.approver_name, kind: created.kind, items: r.items, link: linkFor(r.token), expiresAt: expiry() });
      await sendEmail(r.approver_email, email, r.token_id);
      await rpc('approval_mark_sent', { p_request: r.request_id });
      sent.push({ approver_email: r.approver_email, items: r.items.length });
    } catch (e) {
      const message = (e as Error).message;
      await admin.rpc('approval_mark_failed', { p_request: r.request_id, p_error: message });
      failed.push({ approver_email: r.approver_email, error: message });
    }
  }
  return { sent, failed };
}

async function sendEntries(userId: string, body: { entry_ids?: unknown; emails?: unknown }) {
  const ids = body.entry_ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(x => typeof x === 'string' && UUID.test(x))) {
    throw new UserError('Choose between 1 and 200 entries to send.');
  }
  // Save any validator emails the participant just typed in, on their own activities only.
  if (body.emails && typeof body.emails === 'object') {
    for (const [activityId, email] of Object.entries(body.emails as Record<string, unknown>)) {
      if (!UUID.test(activityId)) continue;
      const clean = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!isEmail(clean)) throw new UserError(`"${String(email).slice(0, 80)}" is not an email address.`);
      const { error } = await admin.from('activities').update({ validator_email: clean }).eq('id', activityId).eq('user_id', userId);
      if (error) throw new UserError(error.message);
    }
  }
  return deliver(await rpc<Created>('approval_create_entries', { p_user: userId, p_entry_ids: ids }));
}

async function sendGoal(userId: string, body: { goal_id?: unknown; advisor_email?: unknown }) {
  if (typeof body.goal_id !== 'string' || !UUID.test(body.goal_id)) throw new UserError('Which goal?');
  if (body.advisor_email !== undefined && body.advisor_email !== null && body.advisor_email !== '') {
    const clean = String(body.advisor_email).trim().toLowerCase();
    if (!isEmail(clean)) throw new UserError(`"${String(body.advisor_email).slice(0, 80)}" is not an email address.`);
    const { error } = await admin.from('profiles').update({ advisor_email: clean }).eq('id', userId);
    if (error) throw new UserError(error.message);
  }
  return deliver(await rpc<Created>('approval_create_goal', { p_user: userId, p_goal: body.goal_id }));
}

async function resend(userId: string, body: { request_id?: unknown }) {
  if (typeof body.request_id !== 'string' || !UUID.test(body.request_id)) throw new UserError('Which request?');
  const created = await rpc<Created>('approval_resend', { p_user: userId, p_request: body.request_id });
  const r = created.requests[0];
  try {
    const email = buildApprovalEmail({ participant: created.participant, approverName: r.approver_name, kind: created.kind, items: r.items, link: linkFor(r.token), expiresAt: expiry() });
    await sendEmail(r.approver_email, email, r.token_id);
  } catch (e) {
    await admin.rpc('approval_resend_done', { p_token: r.token_id, p_ok: false });
    return { sent: [], failed: [{ approver_email: r.approver_email, error: (e as Error).message }] };
  }
  await rpc('approval_resend_done', { p_token: r.token_id, p_ok: true });
  return { sent: [{ approver_email: r.approver_email, items: r.items.length }], failed: [] };
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!APP_URL) return json({ error: 'The approvals function is missing its APP_URL setting.' }, 500);

  // verify_jwt is off for this function (see supabase/config.toml), so check the user here.
  // getUser asks Supabase Auth, so it works with both legacy and new JWT signing keys.
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth, error: authError } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null }, error: null };
  const user = auth?.user;
  if (authError || !user) return json({ error: 'Please sign in again.' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Bad request.' }, 400); }

  try {
    switch (body.action) {
      case 'send-entries': return json(await sendEntries(user.id, body));
      case 'send-goal': return json(await sendGoal(user.id, body));
      case 'resend': return json(await resend(user.id, body));
      default: return json({ error: 'Unknown action.' }, 400);
    }
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: 'Something went wrong sending the email.' }, 500);
  }
}
