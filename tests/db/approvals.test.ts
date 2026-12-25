// Phase 2: email approvals. The Edge Function's database calls are made here as the service
// role; the approval page's calls are made as an anonymous visitor, exactly as in the app.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, rejects, type TestDb, type User } from './harness';
import { daysFromNow, today } from './fixtures';

let t: TestDb, ana: User;
beforeEach(async () => {
  t = await makeDb();
  ana = await t.createUser('Ana');
});

interface Created { participant: string; requests: { request_id: string; token_id: string; token: string; approver_email: string; items: { id: string; snapshot: Record<string, unknown> }[] }[] }

async function activityWith(u: User, name: string, email: string | null) {
  const [a] = await u.q<{ id: string }>(
    `insert into activities (user_id, area, name, validator_name, validator_email) values ($1, 'vps', $2, 'Sam Lee', $3) returning id`, [u.id, name, email]);
  return a.id;
}
async function entry(u: User, activityId: string, hours = 2, date = today()) {
  const [e] = await u.q<{ id: string }>(`insert into entries (user_id, activity_id, date, hours, description) values ($1, $2, $3, $4, 'Sorted cans') returning id`, [u.id, activityId, date, hours]);
  return e.id;
}
const create = async (u: User, ids: string[]) =>
  (await t.service<{ r: Created }>('select approval_create_entries($1, $2) as r', [u.id, ids]))[0].r;
const markSent = (id: string) => t.service('select approval_mark_sent($1)', [id]);
const view = async (token: string) => (await t.anon<{ v: Record<string, any> }>('select approval_view($1) as v', [token]))[0].v;
const respond = async (token: string, name: string, decisions: unknown) =>
  (await t.anon<{ r: Record<string, any> }>('select approval_respond($1, $2, $3) as r', [token, name, JSON.stringify(decisions)]))[0].r;
const statuses = async (u: User) => (await u.q<{ status: string }>('select status from entries order by date, created_at')).map(r => r.status);

/** One activity, `n` entries, emailed and marked sent. */
async function sentBatch(n = 2) {
  const a = await activityWith(ana, 'Food bank', 'sam@foodbank.test');
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(await entry(ana, a, i + 1, daysFromNow(-i)));
  const c = await create(ana, ids);
  await markSent(c.requests[0].request_id);
  return { a, ids, req: c.requests[0] };
}

describe('creating requests', () => {
  it('groups entries into one request per validator email and stores only a hash of each link', async () => {
    const a1 = await activityWith(ana, 'Food bank', 'Sam@FoodBank.test');
    const a2 = await activityWith(ana, 'Library', 'lee@library.test');
    const a3 = await activityWith(ana, 'Shelter', 'sam@foodbank.test');
    const ids = [await entry(ana, a1), await entry(ana, a2), await entry(ana, a3)];
    const c = await create(ana, ids);
    expect(c.participant).toBe('Ana');
    expect(c.requests.map(r => [r.approver_email, r.items.length])).toEqual([['lee@library.test', 1], ['sam@foodbank.test', 2]]);
    expect(c.requests[0].token).toMatch(/^[0-9a-f]{64}$/);
    const stored = await t.admin<{ h: string }>(`select encode(token_hash, 'hex') as h from approval_tokens`);
    expect(stored.map(s => s.h)).not.toContain(c.requests[0].token);
    // Entries stay logged until the email has actually gone out.
    expect(await statuses(ana)).toEqual(['logged', 'logged', 'logged']);
  });

  it('refuses entries without a validator email, with the activity named', async () => {
    const a = await activityWith(ana, 'Food bank', null);
    await rejects(create(ana, [await entry(ana, a)]), /email address for the validator of Food bank/);
  });

  it("refuses the participant's own account email as validator", async () => {
    const a = await activityWith(ana, 'Food bank', 'ANA@example.test');
    await rejects(create(ana, [await entry(ana, a)]), /your own account email/);
  });

  it("refuses someone else's entries", async () => {
    const ben = await t.createUser('Ben');
    const a = await activityWith(ben, 'Gym', 'coach@gym.test');
    await rejects(create(ana, [await entry(ben, a)]), /not yours/);
  });

  it('limits sending to 10 emails an hour', async () => {
    for (let i = 0; i < 10; i++) {
      const a = await activityWith(ana, `Place ${i}`, `v${i}@x.test`);
      await create(ana, [await entry(ana, a)]);
    }
    const a = await activityWith(ana, 'One more', 'v11@x.test');
    await rejects(create(ana, [await entry(ana, a)]), /up to 10 approval emails an hour/);
  });

  it('cannot be called by a signed-in participant or a visitor, only the server', async () => {
    const a = await activityWith(ana, 'Food bank', 'sam@foodbank.test');
    const id = await entry(ana, a);
    await rejects(ana.q('select approval_create_entries($1, $2)', [ana.id, [id]]), /Only the server/);
    await rejects(t.anon('select approval_create_entries($1, $2)', [ana.id, [id]]), /Only the server/);
    const c = await create(ana, [id]);
    await rejects(ana.q('select approval_mark_sent($1)', [c.requests[0].request_id]), /Only the server/);
    await rejects(ana.q('select approval_resend($1, $2)', [ana.id, c.requests[0].request_id]), /Only the server/);
  });

  it('a failed email leaves the entries logged and the link dead', async () => {
    const a = await activityWith(ana, 'Food bank', 'sam@foodbank.test');
    const id = await entry(ana, a);
    const c = await create(ana, [id]);
    await t.service('select approval_mark_failed($1, $2)', [c.requests[0].request_id, 'SMTP down']);
    expect(await statuses(ana)).toEqual(['logged']);
    expect((await view(c.requests[0].token)).state).toBe('invalid');
    // ...and they can be sent again.
    await create(ana, [id]);
  });

  it('refuses to mark sent if an entry changed after the snapshot', async () => {
    const a = await activityWith(ana, 'Food bank', 'sam@foodbank.test');
    const id = await entry(ana, a);
    const c = await create(ana, [id]);
    await t.admin('update entries set hours = 9 where id = $1', [id]);
    await rejects(markSent(c.requests[0].request_id), /Something changed/);
  });
});

describe('the participant cannot approve their own work', () => {
  it('cannot set validated, sent or returned directly', async () => {
    const a = await activityWith(ana, 'Food bank', 'sam@foodbank.test');
    await entry(ana, a);
    for (const s of ['validated', 'sent', 'returned']) {
      await rejects(ana.q(`update entries set status = '${s}'`), /Only your validator/);
    }
  });

  it('cannot read or write the approval tables directly, even after an older file re-grants everything', async () => {
    const { req } = await sentBatch(1);
    await rejects(ana.q('select * from approval_requests'), /permission denied/);
    await rejects(t.anon('select * from approval_tokens'), /permission denied/);
    // schema.sql's tail runs `grant all on all tables ... to authenticated`; row-level security still holds.
    await t.admin('grant all on all tables in schema public to authenticated, anon');
    expect(await ana.q('select * from approval_requests')).toEqual([]);
    expect(await ana.q('select * from approval_tokens')).toEqual([]);
    expect(await t.anon('select * from approval_items')).toEqual([]);
    await ana.q(`update approval_requests set status = 'completed' where id = $1`, [req.request_id]);
    await rejects(ana.q(`insert into approval_requests (user_id, kind, approver_role, approver_email) values ($1, 'entries', 'validator', 'me@x.test')`, [ana.id]), /row-level security/);
    expect(await t.admin('select status from approval_requests where id = $1', [req.request_id])).toEqual([{ status: 'sent' }]);
  });

  it('cannot edit or delete an entry while it is out for approval', async () => {
    const { ids } = await sentBatch(1);
    expect(await statuses(ana)).toEqual(['sent']);
    await rejects(ana.q('update entries set hours = 5 where id = $1', [ids[0]]), /locked/);
    await rejects(ana.q(`update entries set description = 'more' where id = $1`, [ids[0]]), /locked/);
    await rejects(ana.q('delete from entries where id = $1', [ids[0]]), /Cancel the request/);
  });

  it('keeps existing self-reported validated entries, locked, with no approval behind them', async () => {
    const a = await activityWith(ana, 'Food bank', null);
    await t.admin(`insert into entries (user_id, activity_id, date, hours, status) values ($1, $2, current_date, 2, 'validated')`, [ana.id, a]);
    expect(await ana.q('select status, approval_item_id from entries')).toEqual([{ status: 'validated', approval_item_id: null }]);
    await rejects(ana.q('update entries set hours = 3'), /locked/);
  });
});

describe('the approval page', () => {
  it('opening the link shows only that request and changes nothing', async () => {
    const { req } = await sentBatch(2);
    const other = await activityWith(ana, 'Library', 'lee@library.test');
    await create(ana, [await entry(ana, other)]);
    const v1 = await view(req.token), v2 = await view(req.token);
    expect(v1).toEqual(v2);
    expect(v1.state).toBe('ok');
    expect(v1.participant).toBe('Ana');
    expect(v1.items).toHaveLength(2);
    expect(v1.items[0].snapshot).toMatchObject({ activity: 'Food bank', description: 'Sorted cans' });
    expect(v1.items[0].snapshot).not.toHaveProperty('entry_id');
    expect(JSON.stringify(v1)).not.toContain('Library');
    expect(await statuses(ana)).toEqual(['sent', 'sent', 'logged']);
  });

  it('approve: entries become validated and the participant sees who, when and the note', async () => {
    const { req } = await sentBatch(2);
    const items = (await view(req.token)).items as { id: string }[];
    const r = await respond(req.token, '  Sam Lee ', items.map((i, n) => ({ item_id: i.id, decision: 'approved', note: n ? '' : 'Great work' })));
    expect(r).toMatchObject({ state: 'done', approved: 2, returned: 0 });
    expect(await statuses(ana)).toEqual(['validated', 'validated']);
    const [mine] = (await ana.q<{ a: any[] }>('select my_approvals() as a'))[0].a;
    expect(mine).toMatchObject({ status: 'completed', responder_name: 'Sam Lee', approver_email: 'sam@foodbank.test' });
    expect(mine.items.map((i: any) => i.note)).toContain('Great work');
    const linked = await ana.q<{ n: string }>('select count(*)::text as n from entries where approval_item_id is not null');
    expect(linked[0].n).toBe('2');
  });

  it('return: the entry comes back editable and can be sent again', async () => {
    const { req, ids } = await sentBatch(2);
    const items = (await view(req.token)).items as { id: string }[];
    await respond(req.token, 'Sam Lee', [
      { item_id: items[0].id, decision: 'approved' },
      { item_id: items[1].id, decision: 'returned', note: 'That was 1 hour, not 2' },
    ]);
    const rows = await ana.q<{ id: string; status: string }>('select id, status from entries');
    const returned = rows.find(r => r.status === 'returned')!;
    expect(rows.filter(r => r.status === 'validated')).toHaveLength(1);
    await ana.q('update entries set hours = 1 where id = $1', [returned.id]);
    const again = await create(ana, [returned.id]);
    await markSent(again.requests[0].request_id);
    expect(ids).toContain(returned.id);
    expect((await ana.q<{ status: string }>('select status from entries where id = $1', [returned.id]))[0].status).toBe('sent');
  });

  it('the participant cannot answer their own request, even with the link', async () => {
    const { req } = await sentBatch(1);
    const [item] = (await view(req.token)).items;
    await rejects(ana.q('select approval_respond($1, $2, $3)', [req.token, 'Sam Lee', JSON.stringify([{ item_id: item.id, decision: 'approved' }])]), /your own approval request/);
    expect(await statuses(ana)).toEqual(['sent']);
  });

  it('a link can be answered only once', async () => {
    const { req } = await sentBatch(1);
    const [item] = (await view(req.token)).items;
    await respond(req.token, 'Sam Lee', [{ item_id: item.id, decision: 'approved' }]);
    await rejects(respond(req.token, 'Sam Lee', [{ item_id: item.id, decision: 'returned' }]), /already been answered/);
    expect((await view(req.token)).state).toBe('used');
    expect(await statuses(ana)).toEqual(['validated']);
  });

  it('requires a decision for every item and a name', async () => {
    const { req } = await sentBatch(2);
    const items = (await view(req.token)).items as { id: string }[];
    await rejects(respond(req.token, 'Sam Lee', [{ item_id: items[0].id, decision: 'approved' }]), /every item/);
    await rejects(respond(req.token, 'S', items.map(i => ({ item_id: i.id, decision: 'approved' }))), /full name/);
    await rejects(respond(req.token, 'Sam Lee', items.map(i => ({ item_id: i.id, decision: 'validated' }))), /every item/);
    expect(await statuses(ana)).toEqual(['sent', 'sent']);
  });

  it("cannot be used to answer another request's items", async () => {
    const { req } = await sentBatch(1);
    const other = await activityWith(ana, 'Library', 'lee@library.test');
    const c2 = await create(ana, [await entry(ana, other)]);
    await markSent(c2.requests[0].request_id);
    const foreign = (await view(c2.requests[0].token)).items[0].id;
    await rejects(respond(req.token, 'Sam Lee', [{ item_id: foreign, decision: 'approved' }]), /every item/);
  });

  it('an expired link shows as expired and cannot be answered', async () => {
    const { req } = await sentBatch(1);
    const [item] = (await view(req.token)).items;
    await t.admin(`update approval_tokens set expires_at = now() - interval '1 minute'`);
    expect((await view(req.token)).state).toBe('expired');
    await rejects(respond(req.token, 'Sam Lee', [{ item_id: item.id, decision: 'approved' }]), /expired/);
    expect(await statuses(ana)).toEqual(['sent']);
  });

  it('a cancelled request shows as cancelled, and its entries are logged again', async () => {
    const { req } = await sentBatch(1);
    const [item] = (await view(req.token)).items;
    await ana.q('select cancel_approval($1)', [req.request_id]);
    expect(await statuses(ana)).toEqual(['logged']);
    expect((await view(req.token)).state).toBe('cancelled');
    await rejects(respond(req.token, 'Sam Lee', [{ item_id: item.id, decision: 'approved' }]), /cancelled/);
  });

  it("someone else cannot cancel the participant's request", async () => {
    const { req } = await sentBatch(1);
    const ben = await t.createUser('Ben');
    await rejects(ben.q('select cancel_approval($1)', [req.request_id]), /still waiting/);
  });

  it('a tampered or malformed link is invalid', async () => {
    const { req } = await sentBatch(1);
    const flipped = req.token.slice(0, -1) + (req.token.endsWith('0') ? '1' : '0');
    expect((await view(flipped)).state).toBe('invalid');
    expect((await view('not-a-token')).state).toBe('invalid');
    expect((await view("' or 1=1 --")).state).toBe('invalid');
    await rejects(respond(flipped, 'Sam Lee', []), /not valid/);
  });

  it('resend: the new link works and the old one says it was replaced', async () => {
    const { req } = await sentBatch(1);
    const [{ r }] = await t.service<{ r: Created }>('select approval_resend($1, $2) as r', [ana.id, req.request_id]);
    const fresh = r.requests[0];
    // Until the new email has gone out, the old link still works.
    expect((await view(req.token)).state).toBe('ok');
    await t.service('select approval_resend_done($1, true)', [fresh.token_id]);
    expect((await view(req.token)).state).toBe('replaced');
    const [item] = (await view(fresh.token)).items;
    await respond(fresh.token, 'Sam Lee', [{ item_id: item.id, decision: 'approved' }]);
    expect(await statuses(ana)).toEqual(['validated']);
  });

  it('a failed resend leaves the old link working', async () => {
    const { req } = await sentBatch(1);
    const [{ r }] = await t.service<{ r: Created }>('select approval_resend($1, $2) as r', [ana.id, req.request_id]);
    await t.service('select approval_resend_done($1, false)', [r.requests[0].token_id]);
    expect((await view(req.token)).state).toBe('ok');
    expect((await view(r.requests[0].token)).state).toBe('invalid');
  });
});

describe('goals', () => {
  async function goal(u: User) {
    await u.q(`update profiles set advisor_name = 'Dr. Okonkwo', advisor_email = 'okonkwo@school.test' where id = $1`, [u.id]);
    const [g] = await u.q<{ id: string }>(`insert into goals (user_id, area, title, text) values ($1, 'vps', 'Food bank', 'Serve 4 h a week') returning id`, [u.id]);
    return g.id;
  }
  const goalRow = async (u: User) => (await u.q<{ status: string; version: number; title: string }>('select status, version, title from goals'))[0];

  it('the participant cannot sign their own goal', async () => {
    await goal(ana);
    await rejects(ana.q(`update goals set status = 'signed'`), /Only your advisor/);
    await rejects(ana.q(`update goals set status = 'awaiting'`), /Only your advisor/);
    await rejects(ana.q(`insert into goals (user_id, area, title, text, status) values ($1, 'pd', 'x', 'y', 'signed')`, [ana.id]), /start as drafts/);
  });

  it('send, approve, and editing the signed goal (title included) starts a new version', async () => {
    const id = await goal(ana);
    const [{ r }] = await t.service<{ r: Created }>('select approval_create_goal($1, $2) as r', [ana.id, id]);
    await markSent(r.requests[0].request_id);
    expect((await goalRow(ana)).status).toBe('awaiting');
    await rejects(ana.q(`update goals set text = 'Changed'`), /Cancel the request/);

    const v = await view(r.requests[0].token);
    expect(v).toMatchObject({ kind: 'goal', approver_role: 'advisor', items: [{ snapshot: { title: 'Food bank', text: 'Serve 4 h a week', version: 1 } }] });
    await respond(r.requests[0].token, 'L. Okonkwo', [{ item_id: v.items[0].id, decision: 'approved' }]);
    expect(await goalRow(ana)).toMatchObject({ status: 'signed', version: 1 });

    await rejects(ana.q(`update goals set title = 'Food bank and shelter'`), /new, unsigned version \(v2\)/);
    await ana.q(`update goals set title = 'Food bank and shelter', version = 2, status = 'draft'`);
    expect(await goalRow(ana)).toMatchObject({ status: 'draft', version: 2, title: 'Food bank and shelter' });
  });

  it('a returned goal can be edited back into a draft and sent again', async () => {
    const id = await goal(ana);
    const [{ r }] = await t.service<{ r: Created }>('select approval_create_goal($1, $2) as r', [ana.id, id]);
    await markSent(r.requests[0].request_id);
    const v = await view(r.requests[0].token);
    await respond(r.requests[0].token, 'L. Okonkwo', [{ item_id: v.items[0].id, decision: 'returned', note: 'Make it measurable' }]);
    expect((await goalRow(ana)).status).toBe('returned');
    await ana.q(`update goals set text = 'Serve 4 h a week for 2 years', status = 'draft'`);
    await t.service('select approval_create_goal($1, $2)', [ana.id, id]);
  });

  it('needs an advisor email that is not the participant’s own', async () => {
    const id = await goal(ana);
    await ana.q(`update profiles set advisor_email = null where id = $1`, [ana.id]);
    await rejects(t.service('select approval_create_goal($1, $2)', [ana.id, id]), /advisor's email/);
    await ana.q(`update profiles set advisor_email = 'ana@example.test' where id = $1`, [ana.id]);
    await rejects(t.service('select approval_create_goal($1, $2)', [ana.id, id]), /your own account email/);
  });

  it('rejects malformed approver emails', async () => {
    await rejects(ana.q(`update profiles set advisor_email = 'not an email' where id = $1`, [ana.id]), /advisor_email_check/);
    await rejects(ana.q(`insert into activities (user_id, area, name, validator_email) values ($1, 'pd', 'x', 'a@b')`, [ana.id]), /validator_email_check/);
  });
});
