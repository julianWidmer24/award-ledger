// What the Home screen shows: the headline, one jar per area, the level card.
// Built only from what derive.ts already works out (areaProgress, ladder, gate), so the
// numbers always match the rest of the app. Pure: no React, no network, so tests/home can check it.
import { AREAS, GOAL_AREAS, GOAL_STATUS, type AreaKey, type GoalArea, type Level, type Screen } from './data';
import type { Activity, ApprovalRequest, Entry, EntryStatus } from './types';
import { activityById, areaProgress, decisionFor, expeditionCredit, expeditionMeets, expeditionSummary, gate, hoursByArea, isSelfReported, ladder, logWarnings, openRequestFor, sessionWarnings, type DerivedTask, type LogForm, type Snapshot, type Timeline, type Warning } from './derive';
import { addDays, addMonths, fmtDate, toISODate } from './lib/dates';

/** Area names as Home writes them (sentence case, short). */
export const HOME_AREA_NAME: Record<AreaKey, string> = { vps: 'Public service', pd: 'Personal development', pf: 'Physical fitness' };

/** Tiny float slack, so 29.999999 counts as 30 when rounding down or filling a jar. */
const EPS = 1e-9;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** At most one decimal place, no trailing ".0": 30, 12.5, 1.5. */
export const fmtHours = (n: number) => String(round1(n) + 0);  // "+ 0" turns -0 into 0
const hoursWord = (n: number) => (round1(n) === 1 ? 'hour' : 'hours');

// ─── Headline ────────────────────────────────────────────────────────────────
export interface Headline { text: string; hoursIn: number; toGo: number; total: number; allHoursDone: boolean }

/**
 * "60 hours in, 140 to go". Hours in is the total rounded down and hours to go is the sum of
 * what remains rounded up, so neither ever claims more than is true. With nothing left:
 * "All 200 hours done" (the hours only; the level card says if anything else is missing).
 */
export function headline(done: Record<AreaKey, number>, target: Level): Headline {
  const total = AREAS.reduce((n, a) => n + target[a.key], 0);
  const sumDone = AREAS.reduce((n, a) => n + done[a.key], 0);
  const sumLeft = AREAS.reduce((n, a) => n + Math.max(0, target[a.key] - done[a.key]), 0);
  const hoursIn = Math.floor(sumDone + EPS);
  const toGo = Math.ceil(sumLeft - EPS);
  if (toGo <= 0) return { text: `All ${total} hours done`, hoursIn, toGo: 0, total, allHoursDone: true };
  return { text: `${hoursIn} ${hoursIn === 1 ? 'hour' : 'hours'} in, ${toGo} to go`, hoursIn, toGo, total, allHoursDone: false };
}

// ─── Fireflies ───────────────────────────────────────────────────────────────
export const FIREFLIES = 10;

/** One firefly is a tenth of what the chosen level asks for in that area (Gold Medal service: 40 h). */
export const hoursPerFirefly = (req: number) => req / FIREFLIES;

/** How many of the ten fireflies are fully lit: one per whole tenth. */
export const litFireflies = (pct: number) => Math.max(0, Math.min(FIREFLIES, Math.floor(pct * FIREFLIES + EPS)));

/**
 * Opacity of each firefly, bottom first: whole tenths are fully lit, the one being earned glows
 * faintly in proportion (as in the JarFill design), the rest are dark.
 */
export function fireflyGlow(pct: number): number[] {
  return Array.from({ length: FIREFLIES }, (_, n) => {
    const p = Math.max(0, Math.min(1, pct * FIREFLIES - n));
    return p > 0.999 ? 1 : p > 0 ? Math.round((0.2 + 0.5 * p) * 100) / 100 : 0;
  });
}

export const fireflyCaption = (pct: number, req: number) => {
  const per = hoursPerFirefly(req);
  return `${litFireflies(pct)} of ${FIREFLIES} fireflies, ${fmtHours(per)} ${hoursWord(per)} each`;
};

// ─── One jar ─────────────────────────────────────────────────────────────────
export interface JarModel {
  key: AreaKey;
  name: string;
  /** Hours logged and required, already formatted ("30", "12.5"). */
  done: string; req: string;
  /** "70 to go" or "All done". */
  note: string;
  complete: boolean;
  /** 0…1, how full the jar is. */
  pct: number;
  lit: number;
  glow: number[];
  caption: string;
  /** "On pace", "Behind pace" or "Complete" (from areaProgress). */
  paceLabel: string;
  onPace: boolean;
  /** Hours a week over the last weeks, and needed to finish by the deadline. */
  perWeekNow: string;
  perWeekNeeded: string | null;
  /** "Mar 2027", "Complete" or "Never at 0 h/wk". */
  eta: string;
  /** Hours whose validator has signed off. */
  confirmed: string;
  /** For screen readers: the whole jar in one sentence. */
  label: string;
}

export function jars(s: Snapshot, target: Level, t: Timeline): JarModel[] {
  const confirmed = hoursByArea(s, e => e.status === 'validated');
  return areaProgress(s, target, t).map(a => {
    const name = HOME_AREA_NAME[a.key];
    const complete = a.remaining === 0;
    const note = complete ? 'All done' : `${fmtHours(a.remaining)} to go`;
    return {
      key: a.key, name, done: fmtHours(a.done), req: fmtHours(a.req), note, complete,
      pct: a.pct, lit: litFireflies(a.pct), glow: fireflyGlow(a.pct), caption: fireflyCaption(a.pct, a.req),
      paceLabel: a.paceLabel, onPace: a.onPace,
      perWeekNow: fmtHours(a.pace), perWeekNeeded: t.deadline ? fmtHours(a.need) : null,
      eta: a.eta, confirmed: fmtHours(confirmed[a.key]),
      label: `${name}: ${fmtHours(a.done)} of ${fmtHours(a.req)} hours, ${complete ? 'all done' : note}.`,
    };
  });
}

// ─── Level card ──────────────────────────────────────────────────────────────
export interface LevelCard {
  title: string;
  /** True only when ladder() says the level is earned: hours, expedition and time all met. */
  earned: boolean;
  /** "70 public service, 38 personal development and 32 physical fitness" or null when every hour is in. */
  hoursLeft: string | null;
  /** What the expedition must be, and whether it is done. */
  expedition: { needed: string; met: boolean };
  /** From gate(): when the level can be awarded at the earliest. */
  gateText: string;
  gateOpen: boolean;
}

const list = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

export function levelCard(s: Snapshot, target: Level, t: Timeline): LevelCard {
  const step = ladder(s, t).find(l => l.id === target.id);
  const earned = !!step?.earned;
  const left = areaProgress(s, target, t).filter(a => a.remaining > 0)
    .map(a => `${fmtHours(a.remaining)} ${HOME_AREA_NAME[a.key].toLowerCase()}`);
  const g = gate(target, t);
  return {
    title: earned ? `You've met every requirement for the ${target.name}` : target.name,
    earned,
    hoursLeft: left.length ? list(left) : null,
    expedition: { needed: target.expText, met: expeditionMeets(target, expeditionCredit(s)) },
    gateText: g.text,
    gateOpen: t.monthsElapsed >= target.months,
  };
}

/** The pill under the headline. Says only that the requirements are met: the Congressional Award office decides the award. */
export const pillText = (target: Level, earned: boolean) => earned ? `Every requirement met for the ${target.name}` : `Working toward the ${target.name}`;

/** One sentence describing the whole scene, for screen readers. */
export const sceneLabel = (js: JarModel[]) =>
  'A cabin in the forest with three jars of fireflies. ' + js.map(j => `${j.name} ${j.done} of ${j.req} hours`).join(', ') + '.';

// ─── Log hours (SPEC §5) ─────────────────────────────────────────────────────
/** Newest first: by date, then by when it was typed in. */
const newestFirst = <T extends { date: string; created_at: string }>(xs: T[]) =>
  [...xs].sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));

/** The area of the last entry, or Public service if there is none. */
export function defaultArea(s: Snapshot): AreaKey {
  const last = newestFirst(s.entries)[0];
  return s.activities.find(a => a.id === last?.activity_id)?.area ?? 'vps';
}

/** The active activities in an area, most recently used first; never-used ones follow in the order they were added. */
export function activitiesFor(s: Snapshot, area: AreaKey): Activity[] {
  const lastUsed = new Map<string, string>();
  for (const e of newestFirst(s.entries)) if (!lastUsed.has(e.activity_id)) lastUsed.set(e.activity_id, e.date + e.created_at);
  const active = s.activities.filter(a => a.area === area && !a.archived);
  return active
    .map((a, i) => ({ a, i, used: lastUsed.get(a.id) ?? '' }))
    .sort((x, y) => y.used.localeCompare(x.used) || x.i - y.i)
    .map(x => x.a);
}

/** "Food bank — Alameda County" is "Food bank" in short messages. */
export const activityShortName = (a: Pick<Activity, 'name'>) => a.name.split(' — ')[0];

/** A new, empty log form: the given area (or the last entry's), its most recent activity, today, one hour. */
export function freshLogForm(s: Snapshot, t: Timeline, area: AreaKey = defaultArea(s)): LogForm {
  return { area, activityId: activitiesFor(s, area)[0]?.id ?? '', date: toISODate(t.today), mins: 60, desc: '', paid: false, privateBiz: false };
}

/** The dates the Date choices stand for, and the range the date picker allows. */
export function logDates(t: Timeline) {
  const today = toISODate(t.today), yesterday = toISODate(addDays(t.today, -1)), min = toISODate(t.registered);
  return { today, yesterday, yesterdayOk: yesterday >= min, min, max: today };
}

/** The part of the log form a message is about. */
export type LogField = 'activity' | 'date' | 'time' | 'checks';
export type PlacedWarnings = Record<LogField, Warning[]> & { blocked: boolean };

/**
 * Every message logWarnings gives, sorted under the field it is about, so it can sit next to
 * that field. Works by asking the same rule functions again with one thing changed, never by
 * matching words, so a reworded message still lands in the right place:
 *  - date: what sessionWarnings says about this date for a 1-minute session on an empty day
 *  - time: the rest of what sessionWarnings says (length, and the day's total)
 *  - checks: what goes away with "paid" and "private business" unticked
 *  - activity: everything else (no activity in this area, no validator)
 */
export function placeWarnings(f: LogForm, s: Snapshot, t: Timeline): PlacedWarnings {
  const all = logWarnings(f, s, t);
  const texts = (ws: Warning[]) => new Set(ws.map(w => w.text));
  const dateOnly = texts(sessionWarnings({ ...s, entries: [] }, t, f.date, 1));
  const session = texts(sessionWarnings(s, t, f.date, f.mins));
  const withoutChecks = texts(logWarnings({ ...f, paid: false, privateBiz: false }, s, t));
  const out: PlacedWarnings = { activity: [], date: [], time: [], checks: [], blocked: all.some(w => w.block) };
  for (const w of all) {
    const field: LogField = session.has(w.text) ? (dateOnly.has(w.text) ? 'date' : 'time')
      : !withoutChecks.has(w.text) ? 'checks' : 'activity';
    out[field].push(w);
  }
  return out;
}

// ─── Entry status words (SPEC §7): one helper for Home, Entries and friends' profiles ───
export type StatusTone = 'ready' | 'waiting' | 'done' | 'problem' | 'plain';
export interface StatusWords { words: string; tone: StatusTone }

export function entryStatus(s: Snapshot, e: Entry): StatusWords {
  const act = activityById(s, e.activity_id);
  switch (e.status) {
    case 'logged': return act?.validator_name ? { words: 'Ready to send', tone: 'ready' } : { words: 'Needs a validator', tone: 'problem' };
    case 'sent': {
      const open = openRequestFor(s, { entryId: e.id });
      return open ? { words: `With ${open.approver_name ?? act?.validator_name ?? open.approver_email}`, tone: 'waiting' } : { words: 'Not emailed yet', tone: 'problem' };
    }
    case 'validated': return isSelfReported(e) ? { words: 'Self-reported', tone: 'plain' } : { words: 'Confirmed', tone: 'done' };
    case 'returned': return { words: 'Sent back', tone: 'problem' };
  }
}

/** On a friend's profile the validator is private, so no names. */
export function friendEntryStatus(status: EntryStatus): StatusWords {
  return status === 'logged' ? { words: 'Logged', tone: 'plain' }
    : status === 'sent' ? { words: 'Waiting for approval', tone: 'waiting' }
    : status === 'validated' ? { words: 'Confirmed', tone: 'done' }
    : { words: 'Sent back', tone: 'problem' };
}

/** Hours as stored: up to two decimals, no trailing zeros (2.62, 1.5, 3). */
export const fmtStoredHours = (h: number) => String(Math.round(Number(h) * 100) / 100);

/** Why an entry can't be edited, or null if it can. */
export function entryLock(s: Snapshot, e: Entry): string | null {
  const open = openRequestFor(s, { entryId: e.id });
  if (open) return `Locked while ${open.approver_name ?? open.approver_email} checks it. Cancel the request under This week to change it.`;
  if (e.status === 'logged' || e.status === 'returned') return null;
  if (e.status === 'sent') return 'Marked sent before email approvals. Send it by email from This week to have it confirmed.';
  return isSelfReported(e) ? 'Self-reported as confirmed, so it can’t be changed here.' : 'Confirmed by the validator, so it can’t be changed.';
}

/** The validator's note on a returned entry, if they left one. */
export const returnNote = (s: Snapshot, e: Entry) => e.status === 'returned' ? decisionFor(s, e.approval_item_id)?.item.note ?? null : null;

/**
 * Whether a returned entry has been changed since the validator sent it back. The request kept a copy
 * of exactly what they were shown, and a sent entry is locked, so any difference is an edit made after
 * it came back. With no copy to compare (older data), it counts as not fixed. Other statuses: true.
 */
export function fixedSinceReturn(s: Snapshot, e: Entry): boolean {
  if (e.status !== 'returned') return true;
  const shown = decisionFor(s, e.approval_item_id)?.item.snapshot;
  if (!shown?.date) return false;
  return shown.date !== e.date
    || Number(shown.hours) !== Number(e.hours)
    || (shown.description ?? '') !== (e.description ?? '')
    || (!!shown.activity_id && shown.activity_id !== e.activity_id);
}

/** A goal's status on screen. The printed record book keeps its own wording (GOAL_STATUS). */
export const goalStatusLabel = (status: keyof typeof GOAL_STATUS): [string, string] =>
  status === 'returned' ? ['Sent back by advisor', 'tag-accent'] : GOAL_STATUS[status];

// ─── This week (SPEC §6) ─────────────────────────────────────────────────────
export interface TaskPlan {
  /** The large card: the first urgent task, or the first task. */
  next: DerivedTask | null;
  /** Everything else that has a button, in order (the page shows three, then Show all). */
  after: DerivedTask[];
  /** Trip invitations, shown under Requests to answer. */
  invites: DerivedTask[];
  /** Goals waiting on the advisor, shown under Waiting on someone. */
  signing: DerivedTask[];
}

export function planTasks(todo: DerivedTask[]): TaskPlan {
  const invites = todo.filter(t => t.id.startsWith('inv-'));
  const signing = todo.filter(t => t.id.startsWith('sign-'));
  const doable = todo.filter(t => !invites.includes(t) && !signing.includes(t));
  const next = doable.find(t => t.urgent) ?? doable[0] ?? null;
  return { next, after: doable.filter(t => t !== next), invites, signing };
}

/** What a task's button says and does. */
export type TaskAction =
  | { kind: 'send'; label: 'Send shifts' }
  | { kind: 'fix'; label: 'Fix entry' }
  | { kind: 'validator'; label: 'Add validator'; activityId: string }
  | { kind: 'goals'; label: 'Write goal' | 'Revise goal'; area: GoalArea }
  | { kind: 'log'; label: 'Log hours'; area: AreaKey }
  | { kind: 'exp'; label: 'Plan trip' };

export function taskAction(task: DerivedTask): TaskAction | null {
  const [kind, ...rest] = task.id.split('-');
  const param = rest.join('-');
  switch (kind) {
    case 'send': return { kind: 'send', label: 'Send shifts' };
    case 'returned': return { kind: 'fix', label: 'Fix entry' };
    case 'val': return { kind: 'validator', label: 'Add validator', activityId: param };
    case 'goal': return { kind: 'goals', label: 'Write goal', area: param as GoalArea };
    case 'ret': return { kind: 'goals', label: 'Revise goal', area: param as GoalArea };
    case 'pace': return { kind: 'log', label: 'Log hours', area: param as AreaKey };
    case 'exp': return { kind: 'exp', label: 'Plan trip' };
    default: return null;   // inv-* and sign-* have their own places
  }
}

/** Where a task's button goes, in one word for the row ("Goals", "Expedition"). */
export const taskWhere = (a: TaskAction | null) =>
  !a ? '' : a.kind === 'goals' ? 'Goals' : a.kind === 'exp' ? 'Expedition' : a.kind === 'log' ? 'Log hours' : a.kind === 'validator' ? 'Activities' : a.kind === 'fix' ? 'Entries' : 'Send';

/**
 * The task the person just acted on, if it is gone now; otherwise null. Only the task they
 * acted on counts, so one that vanished for another reason (a cancelled request, a changed
 * level, an archived activity, a new day) is never celebrated, and a partial send, which
 * leaves the task with a smaller count, isn't either.
 */
export const finishedTask = (actedOn: string | null, nowIds: string[]) =>
  actedOn && !nowIds.includes(actedOn) ? actedOn : null;

export interface TimelineRow { label: string; value: string }

/** Your timeline: days to the 24th birthday, the earliest award date, the expedition. */
export function timelineRows(s: Snapshot, target: Level, t: Timeline): TimelineRow[] {
  const exp = expeditionSummary(s, target);
  const gateDate = addMonths(t.registered, target.months);
  return [
    { label: 'Days until your 24th birthday', value: t.deadline ? `${t.daysLeft} (${fmtDate(t.deadline)})` : 'Add your birthday in Settings' },
    { label: `Earliest award date for the ${target.name}`, value: t.monthsElapsed >= target.months ? `Reached on ${fmtDate(gateDate)}` : fmtDate(gateDate) },
    { label: 'Expedition', value: exp.status === 'Missing' ? 'Not planned yet' : `${exp.name}: ${exp.status.toLowerCase()}` },
  ];
}

// ─── Waiting on someone ──────────────────────────────────────────────────────
export interface WaitingRow { request: ApprovalRequest; text: string; sent: string; expired: boolean }

/** Open approval requests, expired links first, in words. */
export function waitingRows(s: Snapshot, now = new Date()): WaitingRow[] {
  return s.approvals
    .filter(r => r.status === 'sent' || r.status === 'sending')
    .map(r => {
      const expired = !!r.expires_at && new Date(r.expires_at) < now;
      const name = r.approver_name ?? r.approver_email;
      let text: string;
      if (r.kind === 'goal') {
        const it = r.items[0]?.snapshot;
        text = `${name} is reviewing your goal${it?.title ? `, “${it.title}”` : ''}${it?.version ? ` (version ${it.version})` : ''}`;
      } else {
        // The entry as it is now, else the copy sent in the email.
        const entryOf = (i: ApprovalRequest['items'][number]) => s.entries.find(e => e.id === i.entry_id);
        const n = r.items.length, hours = fmtStoredHours(r.items.reduce((h, i) => h + Number(entryOf(i)?.hours ?? i.snapshot.hours ?? 0), 0));
        const actName = (i: ApprovalRequest['items'][number]) => { const e = entryOf(i); return (e ? activityById(s, e.activity_id)?.name : i.snapshot.activity)?.split(' — ')[0]; };
        const acts = [...new Set(r.items.map(actName).filter(Boolean))];
        text = `${name} is checking ${n} ${n === 1 ? 'session' : 'sessions'} (${hours} h)${acts.length === 1 ? ` of ${acts[0]}` : ''}`;
      }
      const when = (iso: string | null) => (iso ? fmtDate(new Date(iso)) : '—');
      const sent = expired
        ? `The link expired on ${when(r.expires_at)}. Resend it or cancel the request.`
        : `Sent ${when(r.sent_at)} · link works until ${when(r.expires_at)}`;
      return { request: r, text, sent, expired };
    })
    .sort((a, b) => Number(b.expired) - Number(a.expired));
}

export const isGoalArea = (x: string | undefined): x is GoalArea => GOAL_AREAS.some(g => g.key === x);

// ─── Levels tab ──────────────────────────────────────────────────────────────
export interface LevelRow {
  id: Level['id']; name: string; isTarget: boolean; met: boolean;
  hours: string; expedition: string; months: string;
  /** What is still missing, or that every requirement is met (never that it was awarded). */
  status: string;
}

export function levelRows(s: Snapshot, t: Timeline): LevelRow[] {
  const done = hoursByArea(s);
  return ladder(s, t).map(l => {
    const missing: string[] = [];
    for (const a of AREAS) {
      const left = l[a.key] - done[a.key];
      if (left > EPS) missing.push(`${fmtHours(left)} h ${HOME_AREA_NAME[a.key].toLowerCase()}`);
    }
    if (!l.expMet) missing.push(`an expedition of ${l.expText}`);
    const monthsLeft = Math.max(0, l.months - t.monthsElapsed);
    if (monthsLeft) missing.push(`${monthsLeft} more ${monthsLeft === 1 ? 'month' : 'months'} since registration`);
    return {
      id: l.id, name: l.name, isTarget: l.isTarget, met: l.earned,
      hours: `${l.vps} public service, ${l.pd} personal development, ${l.pf} physical fitness`,
      expedition: l.expText, months: l.months ? `${l.months} months after registration` : 'No waiting time',
      status: l.earned ? `You've met every requirement for the ${l.name}` : `Still to do: ${list(missing)}`,
    };
  });
}

// ─── Record book: where each open item is fixed (SPEC §8) ───────────────────
// recordBookSections (derive.ts, not changed) gives each section's open items as sentences.
// This reads the section number and the sentence and says which screen fixes it.
export type SettingsPart = 'activities' | 'profile' | 'account';
export interface BookFix { label: string; screen: Screen; param?: string }

export function bookFix(section: string, issue: string): BookFix | null {
  const n = Number(section);
  if (n === 1) return { label: 'Add it in Settings', screen: 'settings', param: 'profile' };
  if (n === 2) {
    const g = GOAL_AREAS.find(x => issue.startsWith(x.name));
    if (!g) return { label: 'Open Goals', screen: 'goals' };
    const label = / not written$/.test(issue) ? 'Write it' : /returned/.test(issue) ? 'Fix it' : /draft/.test(issue) ? 'Send it' : 'Open goal';
    return { label, screen: 'goals', param: g.key };
  }
  if (n >= 3 && n <= 5) {
    const area = AREAS[n - 3].key;
    if (/ has no validator$/.test(issue)) return { label: 'Add a validator', screen: 'settings', param: 'activities' };
    if (/ h short of /.test(issue)) return { label: 'Log hours', screen: 'log', param: area };
    return { label: 'Go to Home', screen: 'dash' };   // sent / logged / returned entries are handled on Home
  }
  if (n === 6) return / no trip leader /.test(issue) ? { label: 'Add the trip leader', screen: 'exp' } : { label: 'Open Expedition', screen: 'exp' };
  if (n === 7) return { label: 'Add in Settings', screen: 'settings', param: 'activities' };
  if (n === 8 && /^Name your advisor/.test(issue)) return { label: 'Add in Settings', screen: 'settings', param: 'profile' };
  return null;   // e.g. "Final advisor sign-off happens after…": nothing to press yet
}

/** The record book's section states in the shared status words. The print view keeps its own wording. */
export function bookStateWords(state: string): StatusWords {
  if (state === 'Complete') return { words: 'Done', tone: 'done' };
  if (state === 'Blocked') return { words: 'Needs attention', tone: 'problem' };
  if (state === 'In progress') return { words: 'In progress', tone: 'waiting' };
  return { words: 'Last step', tone: 'plain' };   // 'Pending': the advisor's final sign-off, or a section with nothing in it yet
}
