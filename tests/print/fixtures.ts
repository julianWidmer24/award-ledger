// Two made-up participants for checking the printed record book: one complete, one not.
// Dates are relative to today, so the timeline checks in derive.ts see them the same way every day.
import type { Snapshot } from '../../src/derive';
import type { Activity, ApprovalRequest, Entry, Expedition, Goal, Profile } from '../../src/types';

const day = (offset: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
};
const iso = (offset: number) => {
  const d = day(offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ts = (offset: number) => day(offset).toISOString();

const profile = (p: Partial<Profile>): Profile => ({
  id: 'u1', display_name: 'Sam Rivera', school: 'Lincoln High School', avatar_url: null, friend_code: 'ABC123',
  birthday: iso(-17 * 365), registered_on: iso(-300), target_level: 'sc', advisor_name: 'Dr. Ada Okafor', advisor_email: 'ada.okafor@example.org',
  sharing: {}, onboarded_at: ts(-300), created_at: ts(-300), ...p,
});

const activity = (id: string, area: Activity['area'], name: string, v: Partial<Activity> = {}): Activity => ({
  id, user_id: 'u1', area, name, validator_name: null, validator_title: null, validator_contact: null, validator_email: null,
  archived: false, created_at: ts(-290), ...v,
});

let n = 0;
const entry = (activity_id: string, offset: number, hours: number, description: string, status: Entry['status'] = 'validated', approval_item_id: string | null = null): Entry => ({
  id: `e${++n}`, user_id: 'u1', activity_id, date: iso(offset), hours, description, status, approval_item_id, created_at: ts(offset),
});

/** A completed request holding the given approved entries (and returns the item ids in order). */
function approve(requests: ApprovalRequest[], approver: string, email: string, entries: Entry[], decidedOffset: number) {
  const id = `r${requests.length + 1}`;
  const items = entries.map((e, i) => {
    e.approval_item_id = `${id}-i${i}`;
    return { id: e.approval_item_id, entry_id: e.id, goal_id: null, snapshot: { date: e.date, hours: e.hours, description: e.description }, decision: e.status === 'returned' ? 'returned' as const : 'approved' as const, note: e.status === 'returned' ? 'This was a paid shift, please remove it.' : null, decided_at: ts(decidedOffset) };
  });
  requests.push({ id, kind: 'entries', approver_role: 'validator', approver_email: email, approver_name: approver, status: 'completed', created_at: ts(decidedOffset - 2), sent_at: ts(decidedOffset - 2), responded_at: ts(decidedOffset), responder_name: approver, expires_at: null, items });
}

function signGoal(requests: ApprovalRequest[], goal: Goal, version: number, offset: number, current: boolean) {
  const id = `g-${goal.area}-${version}`;
  const item = { id: `${id}-i0`, entry_id: null, goal_id: goal.id, snapshot: { title: goal.title, version }, decision: 'approved' as const, note: null, decided_at: ts(offset) };
  if (current) goal.approval_item_id = item.id;
  requests.push({ id, kind: 'goal', approver_role: 'advisor', approver_email: 'ada.okafor@example.org', approver_name: 'Dr. Ada Okafor', status: 'completed', created_at: ts(offset - 1), sent_at: ts(offset - 1), responded_at: ts(offset), responder_name: 'Ada Okafor', expires_at: null, items: [item] });
}

const goal = (area: Goal['area'], title: string, text: string, g: Partial<Goal> = {}): Goal => ({
  id: `goal-${area}`, user_id: 'u1', area, title, text, version: 1, status: 'signed', dated: iso(-295),
  history: [{ v: 1, note: 'Initial goal', date: iso(-295), text }], approval_item_id: null, updated_at: ts(-295), ...g,
});

const expedition = (x: Partial<Expedition>): Expedition => ({
  id: 'x1', user_id: 'u1', name: 'Lost Coast Trail', location: 'King Range, California', start_date: iso(-60), end_date: iso(-58), status: 'completed',
  purpose: 'Plan and lead a three-day coastal backpacking trip, handling permits, tide tables and food for three people.',
  itinerary: [
    { day: 'Day 1', route: 'Mattole trailhead to Punta Gorda lighthouse, timing the tide zones', miles: '8', camp: 'Cooskie Creek' },
    { day: 'Day 2', route: 'Cooskie Creek to Big Flat, beach walking and river crossings', miles: '10', camp: 'Big Flat' },
    { day: 'Day 3', route: 'Big Flat to Black Sands Beach', miles: '7', camp: '' },
  ],
  validator_name: 'Jordan Lee', validator_title: 'Wilderness First Responder, trip leader', validator_contact: '(707) 555-0142', reflection: null, created_at: ts(-120), ...x,
});

export function completeSnapshot(): Snapshot {
  n = 0;
  const requests: ApprovalRequest[] = [];
  const activities = [
    activity('a1', 'vps', 'Food bank — Saturday sorting shift', { validator_name: 'Maria Chen', validator_title: 'Volunteer coordinator, Eastside Food Bank', validator_contact: '(510) 555-0199', validator_email: 'maria@example.org' }),
    activity('a2', 'vps', 'Library homework club', { validator_name: 'Tom Alvarez', validator_title: 'Youth services librarian', validator_email: 'talvarez@example.org', archived: true }),
    activity('a3', 'pd', 'Classical guitar', { validator_name: 'Elena Petrova', validator_title: 'Guitar teacher', validator_contact: 'elena@example.org' }),
    activity('a4', 'pf', 'Cross-country running', { validator_name: 'Coach Dana Brooks', validator_title: 'Head coach, Lincoln XC', validator_email: 'dbrooks@example.org' }),
  ];
  const vps1 = Array.from({ length: 22 }, (_, i) => entry('a1', -280 + i * 10, 2, i % 4 === 0 ? 'Sorted and boxed donated produce; trained two new volunteers on the date-check rules.' : 'Sorting shift.'));
  const vps2 = Array.from({ length: 9 }, (_, i) => entry('a2', -250 + i * 7, 2, 'Helped middle schoolers with math homework.'));
  const pd = Array.from({ length: 16 }, (_, i) => entry('a3', -270 + i * 14, 2, i === 3 ? 'Worked through the Carcassi étude no. 3 and recorded it for my teacher.' : 'Lesson and practice.'));
  const pf = Array.from({ length: 16 }, (_, i) => entry('a4', -275 + i * 14, 2, 'Team practice: intervals and a long run.'));
  approve(requests, 'Maria Chen', 'maria@example.org', vps1.slice(0, 20), -60);
  approve(requests, 'Tom Alvarez', 'talvarez@example.org', vps2, -150);
  approve(requests, 'Elena Petrova', 'elena@example.org', pd, -20);
  approve(requests, 'Dana Brooks', 'dbrooks@example.org', pf.slice(1), -25);
  // vps1[20], vps1[21] and pf[0] stay validated with no request behind them: self-reported before email approvals.

  const vpsGoal = goal('vps', 'Keep a local food bank running on Saturdays', 'Volunteer two hours most Saturdays at the Eastside Food Bank, and by spring train new volunteers on intake.', {
    version: 2, dated: iso(-200),
    history: [
      { v: 2, note: 'Added training new volunteers', date: iso(-200), text: 'Volunteer two hours most Saturdays at the Eastside Food Bank, and by spring train new volunteers on intake.' },
      { v: 1, note: 'Initial goal', date: iso(-295), text: 'Volunteer two hours most Saturdays at the Eastside Food Bank.' },
    ],
  });
  const goals = [
    vpsGoal,
    goal('pd', 'Play a full classical piece', 'Learn and perform three Carcassi études from memory at the spring recital.'),
    goal('pf', 'Run a sub-20-minute 5K', 'Train with the cross-country team and run 5K under 20 minutes by the end of the season.'),
    goal('exp', 'Lead a coastal backpacking trip', 'Plan and lead a three-day backpacking trip on the Lost Coast Trail, including permits, tides and food.'),
  ];
  signGoal(requests, vpsGoal, 1, -290, false);
  signGoal(requests, vpsGoal, 2, -195, true);
  signGoal(requests, goals[1], 1, -290, true);
  signGoal(requests, goals[2], 1, -290, true);
  // goals[3] stays signed with no request: self-reported.

  const x = expedition({});
  return {
    profile: profile({}),
    activities, entries: [...vps1, ...vps2, ...pd, ...pf], goals,
    expeditions: [x],
    memberships: [{ expedition_id: 'x1', role: 'owner', status: 'accepted', invited_by: null, reflection: 'I booked the permit three months out and planned around the tide table, which meant one 5 a.m. start. On day two the river crossing at Big Flat was higher than expected, so we waited an hour and crossed at the braided section instead. I would pack less food next time.' }],
    expeditionInvites: [], resources: [], approvals: requests,
  };
}

export function incompleteSnapshot(): Snapshot {
  n = 0;
  const requests: ApprovalRequest[] = [];
  const activities = [
    activity('b1', 'vps', 'Animal shelter dog walking', { validator_name: 'Priya Natarajan', validator_title: 'Shelter volunteer lead', validator_email: 'priya@example.org' }),
    activity('b2', 'pd', 'Learning Spanish'),
    activity('b3', 'pf', 'Swimming', { validator_name: 'Coach Kim' }),
  ];
  const vps = [entry('b1', -40, 1.5, 'Walked four dogs.'), entry('b1', -33, 2, 'Walked dogs and cleaned kennels.'), entry('b1', -26, 2, 'Paid shift covering the front desk.', 'returned'), entry('b1', -19, 1.5, 'Walked dogs.', 'sent'), entry('b1', -5, 2, null as unknown as string, 'logged')];
  approve(requests, 'Priya Natarajan', 'priya@example.org', vps.slice(0, 3), -10);
  requests.push({ id: 'open', kind: 'entries', approver_role: 'validator', approver_email: 'priya@example.org', approver_name: 'Priya Natarajan', status: 'sent', created_at: ts(-3), sent_at: ts(-3), responded_at: null, responder_name: null, expires_at: ts(27), items: [{ id: 'open-i0', entry_id: vps[3].id, goal_id: null, snapshot: {}, decision: null, note: null, decided_at: null }] });
  return {
    profile: profile({ display_name: 'Alex Kim', registered_on: iso(-60), target_level: 'gm', advisor_name: null, advisor_email: null, school: null }),
    activities,
    entries: [...vps, entry('b2', -20, 1, 'Duolingo and a conversation group.', 'logged'), entry('b3', -15, 1, 'Laps.', 'validated')],
    goals: [
      goal('vps', 'Help at the animal shelter', 'Walk dogs at the county shelter every week.', { status: 'draft' }),
      goal('pd', 'Hold a conversation in Spanish', 'Reach conversational Spanish by the end of the school year.', { status: 'returned', approval_item_id: null }),
    ],
    expeditions: [expedition({ id: 'x2', name: 'Yosemite backpacking', location: 'Yosemite National Park', start_date: iso(30), end_date: iso(34), status: 'planned', purpose: null, itinerary: [], validator_name: null, validator_title: null, validator_contact: null })],
    memberships: [], expeditionInvites: [], resources: [], approvals: requests,
  };
}
