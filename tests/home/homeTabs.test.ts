// Home tabs rules (SPEC §6 and §7): status words, the next step, each task's button, when a task
// counts as done, the waiting and timeline rows, and the Levels wording.
import { describe, expect, it } from 'vitest';
import { levelById } from '../../src/data';
import { tasks, timeline, type DerivedTask, type Snapshot } from '../../src/derive';
import { entryLock, entryStatus, fixedSinceReturn, goalStatusLabel, finishedTask, fmtStoredHours, friendEntryStatus, levelRows, planTasks, returnNote, taskAction, timelineRows, waitingRows } from '../../src/homeModel';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

const inc = incompleteSnapshot();
const byNote = (s: Snapshot, note: string | null) => s.entries.find(e => e.description === note)!;
const task = (id: string, urgent = false): DerivedTask => ({ id, title: id, sub: '', screen: 'dash', urgent });

describe('status words (one helper for every screen)', () => {
  it('says each stored status in plain words', () => {
    expect(entryStatus(inc, byNote(inc, null)).words).toBe('Ready to send');                                  // logged, validator named
    expect(entryStatus(inc, byNote(inc, 'Duolingo and a conversation group.')).words).toBe('Needs a validator'); // logged, none
    expect(entryStatus(inc, byNote(inc, 'Walked dogs.')).words).toBe('With Priya Natarajan');                  // sent, request open
    expect(entryStatus(inc, byNote(inc, 'Walked four dogs.')).words).toBe('Confirmed');                         // validated by email
    expect(entryStatus(inc, byNote(inc, 'Laps.')).words).toBe('Self-reported');                                 // validated, no approval
    expect(entryStatus(inc, byNote(inc, 'Paid shift covering the front desk.')).words).toBe('Sent back');      // returned
  });
  it('says "Not emailed yet" for an entry marked sent with no request out', () => {
    const s: Snapshot = { ...inc, approvals: inc.approvals.filter(r => r.id !== 'open') };
    expect(entryStatus(s, byNote(s, 'Walked dogs.')).words).toBe('Not emailed yet');
  });
  it('keeps the validator private on a friend’s profile', () => {
    expect(['logged', 'sent', 'validated', 'returned'].map(x => friendEntryStatus(x as never).words))
      .toEqual(['Logged', 'Waiting for approval', 'Confirmed', 'Sent back']);
  });
});

describe('entries', () => {
  it('shows stored hours with up to two decimals', () => {
    expect([0.62, 2.5, 3, 1.333].map(fmtStoredHours)).toEqual(['0.62', '2.5', '3', '1.33']);
  });
  it('lets logged and returned entries change, and says why the others are locked', () => {
    expect(entryLock(inc, byNote(inc, null))).toBeNull();
    expect(entryLock(inc, byNote(inc, 'Paid shift covering the front desk.'))).toBeNull();
    expect(entryLock(inc, byNote(inc, 'Walked dogs.'))).toMatch(/Locked while Priya Natarajan checks it/);
    expect(entryLock(inc, byNote(inc, 'Walked four dogs.'))).toMatch(/Confirmed by the validator/);
    expect(entryLock(inc, byNote(inc, 'Laps.'))).toMatch(/Self-reported/);
  });
  it('knows whether a returned entry was changed since it came back', () => {
    const back = byNote(inc, 'Paid shift covering the front desk.');
    expect(fixedSinceReturn(inc, back)).toBe(false);
    const edit = (p: object) => fixedSinceReturn({ ...inc, entries: inc.entries.map(e => (e.id === back.id ? { ...e, ...p } : e)) }, { ...back, ...p });
    expect(edit({ description: 'Volunteer front desk shift.' })).toBe(true);
    expect(edit({ hours: 1.5 })).toBe(true);
    expect(edit({ date: '2020-01-01' })).toBe(true);
    expect(edit({ hours: String(back.hours) })).toBe(false);                   // same value, stored as text: not a change
    expect(fixedSinceReturn(inc, { ...back, approval_item_id: null })).toBe(false); // no copy to compare: not fixed
    expect(fixedSinceReturn(inc, byNote(inc, null))).toBe(true);               // not returned at all
  });
  it('says "Sent back" for goals on screen too', () => {
    expect(goalStatusLabel('returned')[0]).toBe('Sent back by advisor');
    expect(goalStatusLabel('draft')[0]).toBe('Draft');
  });
  it('finds the validator’s note on a returned entry', () => {
    expect(returnNote(inc, byNote(inc, 'Paid shift covering the front desk.'))).toBe('This was a paid shift, please remove it.');
    expect(returnNote(inc, byNote(inc, 'Walked four dogs.'))).toBeNull();
  });
});

describe('This week', () => {
  it('makes the first urgent task the next step, else the first task', () => {
    expect(planTasks([task('goal-vps'), task('returned', true), task('exp')]).next?.id).toBe('returned');
    expect(planTasks([task('goal-vps'), task('exp')]).next?.id).toBe('goal-vps');
    expect(planTasks([]).next).toBeNull();
  });
  it('puts invitations under Requests and advisor signatures under Waiting, never as the next step', () => {
    const p = planTasks([task('inv-x', true), task('sign-pd'), task('goal-vps')]);
    expect(p).toMatchObject({ next: { id: 'goal-vps' }, after: [], invites: [{ id: 'inv-x' }], signing: [{ id: 'sign-pd' }] });
  });
  it('lists the rest in order after the next step', () => {
    const p = planTasks(tasks(inc, levelById('gm'), timeline(inc.profile)));
    expect(p.next?.id).toBe('returned');
    expect(p.after.map(t => t.id)).not.toContain('returned');
    expect(p.after[0].id).toBe('send');
  });
  it('gives each task the button the spec names', () => {
    expect(taskAction(task('send'))).toEqual({ kind: 'send', label: 'Send shifts' });
    expect(taskAction(task('returned'))).toEqual({ kind: 'fix', label: 'Fix entry' });
    expect(taskAction(task('val-b2'))).toEqual({ kind: 'validator', label: 'Add validator', activityId: 'b2' });
    expect(taskAction(task('goal-pd'))).toEqual({ kind: 'goals', label: 'Write goal', area: 'pd' });
    expect(taskAction(task('ret-exp'))).toEqual({ kind: 'goals', label: 'Revise goal', area: 'exp' });
    expect(taskAction(task('pace-pf'))).toEqual({ kind: 'log', label: 'Log hours', area: 'pf' });
    expect(taskAction(task('exp'))).toEqual({ kind: 'exp', label: 'Plan trip' });
    expect(taskAction(task('inv-x'))).toBeNull();
    expect(taskAction(task('sign-pd'))).toBeNull();
  });
  it('a task counts as done only if it is the one acted on and it is gone', () => {
    expect(finishedTask('send', ['returned', 'exp'])).toBe('send');
    expect(finishedTask('send', ['send', 'exp'])).toBeNull();        // partial send: still there, smaller count
    expect(finishedTask(null, ['exp'])).toBeNull();                   // something vanished on its own: no celebration
    expect(finishedTask('val-b2', ['val-b2'])).toBeNull();
  });
  it('cancelling a request while sending is open does not finish Send shifts', () => {
    // Cancelling unlocks the entry, so there is more to send, not less: the task stays.
    const t = timeline(inc.profile), gm = levelById('gm');
    const cancelled: Snapshot = { ...inc, approvals: inc.approvals.map(r => r.id === 'open' ? { ...r, status: 'cancelled' } : r) };
    const after = tasks(cancelled, gm, t);
    expect(finishedTask('send', after.map(x => x.id))).toBeNull();
    expect(after.find(x => x.id === 'send')?.title).toMatch(/^Send 3 entries/);
  });
});

describe('Waiting on someone and the timeline', () => {
  it('describes each open request, with expired links first', () => {
    const rows = waitingRows(inc);
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe('Priya Natarajan is checking 1 session (1.5 h) of Animal shelter dog walking');
    expect(rows[0].expired).toBe(false);
    const old = { ...inc.approvals.find(r => r.id === 'open')!, id: 'old', expires_at: new Date(Date.now() - 864e5).toISOString() };
    const both = waitingRows({ ...inc, approvals: [...inc.approvals, old] });
    expect(both.map(r => r.request.id)).toEqual(['old', 'open']);
    expect(both[0].sent).toMatch(/^The link expired on/);
  });
  it('shows days left, the earliest award date and the expedition', () => {
    const rows = timelineRows(inc, levelById('gm'), timeline(inc.profile));
    expect(rows.map(r => r.label)).toEqual(['Days until your 24th birthday', 'Earliest award date for the Gold Medal', 'Expedition']);
    expect(rows[2].value).toBe('Yosemite backpacking: planned');
    const noBirthday = timelineRows({ ...inc, profile: { ...inc.profile, birthday: null } }, levelById('gm'), timeline({ ...inc.profile, birthday: null }));
    expect(noBirthday[0].value).toBe('Add your birthday in Settings');
  });
});

describe('Levels tab', () => {
  it('says what is missing, and never that a level was awarded', () => {
    const c = completeSnapshot();
    const rows = levelRows(c, timeline(c.profile));
    expect(rows).toHaveLength(6);
    const sc = rows.find(r => r.id === 'sc')!;
    expect(sc).toMatchObject({ met: true, isTarget: true, status: "You've met every requirement for the Silver Certificate" });
    expect(rows.every(r => !/award(ed)?\b|earned/i.test(r.status))).toBe(true);
    const gm = rows.find(r => r.id === 'gm')!;
    expect(gm.met).toBe(false);
    expect(gm.status).toMatch(/^Still to do: .*h public service.*an expedition of 4 overnights/);
  });
});
