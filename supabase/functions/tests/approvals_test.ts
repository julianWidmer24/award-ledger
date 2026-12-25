// Runs the approvals handler against a fake Supabase (Auth + PostgREST) on localhost, with
// email in log mode. Checks the function's own job: authenticating the caller, saving typed-in
// emails only on the caller's rows, and marking each request sent or failed depending on the
// email. The database rules themselves are tested in tests/db/approvals.test.ts.
//
//   cd supabase/functions && deno test --allow-env --allow-net tests/
import { assert, assertEquals } from 'jsr:@std/assert@1';

type Call = { method: string; path: string; query: string; body: unknown };
const calls: Call[] = [];
let createResponse: unknown = null;

const server = Deno.serve({ port: 0, onListen: () => {} }, async req => {
  const url = new URL(req.url);
  const body = req.method === 'GET' ? null : await req.json().catch(() => null);
  calls.push({ method: req.method, path: url.pathname, query: url.search, body });
  if (url.pathname === '/auth/v1/user') {
    return req.headers.get('Authorization') === 'Bearer good-user-token'
      ? Response.json({ id: '11111111-1111-4111-8111-111111111111', email: 'ana@example.test', aud: 'authenticated' })
      : Response.json({ msg: 'invalid JWT' }, { status: 401 });
  }
  if (url.pathname.startsWith('/rest/v1/rpc/approval_create')) return Response.json(createResponse);
  if (url.pathname.startsWith('/rest/v1/rpc/approval_resend') && !url.pathname.endsWith('_done')) return Response.json(createResponse);
  if (url.pathname.startsWith('/rest/v1/rpc/')) return new Response(null, { status: 204 });
  if (url.pathname.startsWith('/rest/v1/')) return new Response(null, { status: 204 });
  return new Response('not found', { status: 404 });
});

Deno.env.set('SUPABASE_URL', `http://localhost:${server.addr.port}`);
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
Deno.env.set('APP_URL', 'https://app.example.test/');
Deno.env.set('EMAIL_MODE', 'log');
const { handler } = await import('../approvals/handler.ts');

const ENTRY = '22222222-2222-4222-8222-222222222222';
const ACTIVITY = '33333333-3333-4333-8333-333333333333';
const created = (n = 1) => ({
  participant: 'Ana <b>', kind: 'entries',
  requests: Array.from({ length: n }, (_, i) => ({
    request_id: `4444444${i}-4444-4444-8444-444444444444`, token_id: `5555555${i}-5555-4555-8555-555555555555`,
    token: 'ab'.repeat(32), approver_email: `v${i}@x.test`, approver_name: 'Sam',
    items: [{ snapshot: { date: '2026-12-20', hours: 2, activity: 'Food bank', description: 'Sorted cans' } }],
  })),
});
const post = (body: unknown, token = 'good-user-token') =>
  handler(new Request('http://fn/approvals', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const rpcCalls = (name: string) => calls.filter(c => c.path === `/rest/v1/rpc/${name}`);

// Capture console.log so we can see the logged email without printing it.
const logged: string[] = [];
const realLog = console.log;
console.log = (...a: unknown[]) => { logged.push(a.join(' ')); };

Deno.test('rejects callers who are not signed in', async () => {
  calls.length = 0;
  const res = await post({ action: 'send-entries', entry_ids: [ENTRY] }, 'forged');
  assertEquals(res.status, 401);
  assertEquals(rpcCalls('approval_create_entries').length, 0);
});

Deno.test('answers the browser preflight with CORS headers', async () => {
  const res = await handler(new Request('http://fn/approvals', { method: 'OPTIONS' }));
  assertEquals(res.status, 200);
  assert(res.headers.get('Access-Control-Allow-Origin'));
  await res.body?.cancel();
});

Deno.test('a GET does nothing', async () => {
  calls.length = 0;
  const res = await handler(new Request('http://fn/approvals?action=send-entries'));
  assertEquals(res.status, 405);
  await res.body?.cancel();
  assertEquals(calls.length, 0);
});

Deno.test('sends, logs the email with the approval link, and marks the request sent', async () => {
  calls.length = 0; logged.length = 0; createResponse = created(1);
  const res = await post({ action: 'send-entries', entry_ids: [ENTRY], emails: { [ACTIVITY]: ' Sam@FoodBank.test ' } });
  assertEquals(res.status, 200);
  assertEquals((await res.json()).sent.length, 1);
  // The typed email is saved lowercased, and only on the caller's own activity.
  const patch = calls.find(c => c.method === 'PATCH' && c.path === '/rest/v1/activities')!;
  assertEquals(patch.body, { validator_email: 'sam@foodbank.test' });
  assert(patch.query.includes(`id=eq.${ACTIVITY}`) && patch.query.includes('user_id=eq.11111111-1111-4111-8111-111111111111'));
  assertEquals(rpcCalls('approval_create_entries')[0].body, { p_user: '11111111-1111-4111-8111-111111111111', p_entry_ids: [ENTRY] });
  assertEquals(rpcCalls('approval_mark_sent').length, 1);
  assertEquals(rpcCalls('approval_mark_failed').length, 0);
  const email = logged.join('\n');
  assert(email.includes('https://app.example.test/#/approve/' + 'ab'.repeat(32)));
});

Deno.test('rejects a malformed validator email before creating anything', async () => {
  calls.length = 0; createResponse = created(1);
  const res = await post({ action: 'send-entries', entry_ids: [ENTRY], emails: { [ACTIVITY]: 'not an email' } });
  assertEquals(res.status, 400);
  assertEquals(rpcCalls('approval_create_entries').length, 0);
});

Deno.test('when the email fails, the request is marked failed and never sent', async () => {
  calls.length = 0; createResponse = created(2);
  Deno.env.delete('EMAIL_MODE');               // no provider key either, so sending throws
  try {
    const res = await post({ action: 'send-entries', entry_ids: [ENTRY] });
    const out = await res.json();
    assertEquals(out.sent.length, 0);
    assertEquals(out.failed.length, 2);
    assertEquals(rpcCalls('approval_mark_sent').length, 0);
    assertEquals(rpcCalls('approval_mark_failed').length, 2);
  } finally { Deno.env.set('EMAIL_MODE', 'log'); }
});

Deno.test('resend replaces the old link only after the new email went out', async () => {
  calls.length = 0; createResponse = created(1);
  const res = await post({ action: 'resend', request_id: '44444440-4444-4444-8444-444444444444' });
  assertEquals((await res.json()).sent.length, 1);
  assertEquals((rpcCalls('approval_resend_done')[0].body as { p_ok: boolean }).p_ok, true);

  calls.length = 0;
  Deno.env.delete('EMAIL_MODE');
  try {
    const res2 = await post({ action: 'resend', request_id: '44444440-4444-4444-8444-444444444444' });
    assertEquals((await res2.json()).failed.length, 1);
    assertEquals((rpcCalls('approval_resend_done')[0].body as { p_ok: boolean }).p_ok, false);
  } finally { Deno.env.set('EMAIL_MODE', 'log'); }
});

Deno.test({ name: 'cleanup', fn: async () => { console.log = realLog; await server.shutdown(); }, sanitizeOps: false, sanitizeResources: false });
