// The printable record book: everything the official Participant Record Book asks for, gathered
// from a participant's data. Pure — no network, no React — so it can be checked with fixtures.
import { AREAS, GOAL_AREAS, GOAL_STATUS, type AreaKey, type GoalArea, type Level } from './data';
import { decisionFor, expeditionNights, isSelfReported, recordBookSections, type Snapshot, type Timeline } from './derive';
import type { Activity, Entry, Expedition, Goal } from './types';
import { parseISODate } from './lib/dates';

/** Who signed or approved something, or that the participant marked it themselves. */
export type Signoff =
  | { kind: 'email'; name: string; email: string; at: string }
  | { kind: 'self' };

export interface BookGoalVersion { v: number; date: string; note: string; text: string; signoff: Signoff | null }

export interface BookGoal {
  area: GoalArea;
  areaName: string;
  goal: null | {
    title: string; text: string; version: number; dated: string;
    status: Goal['status']; statusLabel: string; draft: boolean;
    signoff: Signoff | null;
    /** Newest first; includes the current version. */
    versions: BookGoalVersion[];
  };
}

export type RowApproval =
  | { kind: 'approved'; name: string; at: string }
  | { kind: 'self' }
  | { kind: 'returned'; name: string; at: string; note: string | null }
  | { kind: 'sent' }
  | { kind: 'logged' };

export interface BookRow {
  id: string; date: string; hours: number; description: string | null;
  activity: string; archived: boolean;
  validator: string | null;
  approval: RowApproval;
}

export interface BookArea {
  key: AreaKey; name: string; required: number;
  total: number; validated: number;
  /** Months with at least one session, per year: the official "check all months" grid. */
  months: { year: number; active: boolean[] }[];
  monthCount: number;
  rows: BookRow[];
}

export interface BookExpedition {
  id: string; name: string; location: string | null;
  start: string; end: string; days: number; nights: number;
  completed: boolean; notEnded: boolean;
  purpose: string | null;
  itinerary: Expedition['itinerary'];
  validator: { name: string | null; title: string | null; contact: string | null };
  reflection: string | null;
}

export interface BookValidator {
  for: string; area: string; archived: boolean; hours: number | null;
  name: string | null; title: string | null; contact: string | null; email: string | null;
  complete: boolean;
}

export interface BookModel {
  level: Level;
  draft: boolean;
  openItems: string[];
  participant: { name: string; email: string | null; birthday: string | null; school: string | null; registered: string | null; deadline: Date | null };
  advisor: { name: string | null; email: string | null };
  goals: BookGoal[];
  areas: BookArea[];
  expeditions: BookExpedition[];
  validators: BookValidator[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const byDate = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at);

function goalSignoff(s: Snapshot, goal: Goal, version: number): Signoff | null {
  // The current version's decision is on the goal itself; earlier versions are found in the request history.
  const current = version === goal.version ? decisionFor(s, goal.approval_item_id) : null;
  const hit = current?.item.decision === 'approved' ? current : (() => {
    for (const request of s.approvals) {
      const item = request.items.find(i => i.goal_id === goal.id && i.snapshot.version === version && i.decision === 'approved');
      if (item) return { request, item };
    }
    return null;
  })();
  if (hit && hit.item.decided_at) return { kind: 'email', name: hit.request.responder_name ?? hit.request.approver_name ?? hit.request.approver_email, email: hit.request.approver_email, at: hit.item.decided_at };
  if (version === goal.version && isSelfReported(goal)) return { kind: 'self' };
  return null;
}

function rowApproval(s: Snapshot, e: Entry): RowApproval {
  const d = decisionFor(s, e.approval_item_id);
  const name = d ? d.request.responder_name ?? d.request.approver_name ?? d.request.approver_email : '';
  if (e.status === 'validated') return d?.item.decided_at ? { kind: 'approved', name, at: d.item.decided_at } : { kind: 'self' };
  if (e.status === 'returned') return { kind: 'returned', name, at: d?.item.decided_at ?? '', note: d?.item.note ?? null };
  return { kind: e.status === 'sent' ? 'sent' : 'logged' };
}

const validatorLine = (a: Activity | undefined) =>
  a?.validator_name ? [a.validator_name, a.validator_title].filter(Boolean).join(', ') : null;

export function bookModel(s: Snapshot, target: Level, t: Timeline, email: string | null = null): BookModel {
  const p = s.profile;
  const openItems = recordBookSections(s, target, t).flatMap(x => x.issues.map(i => `${x.title}: ${i}`));
  const actById = new Map(s.activities.map(a => [a.id, a]));
  const hoursByAct = new Map<string, number>();
  for (const e of s.entries) hoursByAct.set(e.activity_id, (hoursByAct.get(e.activity_id) ?? 0) + Number(e.hours));

  const goals: BookGoal[] = GOAL_AREAS.map(g => {
    const goal = s.goals.find(x => x.area === g.key);
    if (!goal || !goal.text.trim()) return { area: g.key, areaName: g.name, goal: null };
    const history = goal.history.length ? goal.history : [{ v: goal.version, note: 'Initial goal', date: goal.dated, text: goal.text }];
    return {
      area: g.key, areaName: g.name,
      goal: {
        title: goal.title, text: goal.text, version: goal.version, dated: goal.dated,
        status: goal.status, statusLabel: GOAL_STATUS[goal.status][0], draft: goal.status !== 'signed',
        signoff: goal.status === 'signed' ? goalSignoff(s, goal, goal.version) : null,
        versions: [...history].sort((a, b) => b.v - a.v).map(h => ({ ...h, signoff: goalSignoff(s, goal, h.v) })),
      },
    };
  });

  const areas: BookArea[] = AREAS.map(a => {
    // Archived activities still count when they have hours.
    const entries = s.entries.filter(e => actById.get(e.activity_id)?.area === a.key).sort(byDate);
    const years = new Map<number, boolean[]>();
    for (const e of entries) {
      const d = parseISODate(e.date);
      if (!d) continue;
      const row = years.get(d.getFullYear()) ?? Array<boolean>(12).fill(false);
      row[d.getMonth()] = true;
      years.set(d.getFullYear(), row);
    }
    const months = [...years.entries()].sort(([x], [y]) => x - y).map(([year, active]) => ({ year, active }));
    return {
      key: a.key, name: a.name, required: target[a.key],
      total: round1(entries.reduce((n, e) => n + Number(e.hours), 0)),
      validated: round1(entries.filter(e => e.status === 'validated').reduce((n, e) => n + Number(e.hours), 0)),
      months, monthCount: months.reduce((n, y) => n + y.active.filter(Boolean).length, 0),
      rows: entries.map(e => {
        const act = actById.get(e.activity_id);
        return { id: e.id, date: e.date, hours: Number(e.hours), description: e.description, activity: act?.name ?? 'Unknown activity', archived: !!act?.archived, validator: validatorLine(act), approval: rowApproval(s, e) };
      }),
    };
  });

  // Completed trips, or the next planned one when nothing is completed yet.
  const today = t.today;
  const completed = s.expeditions.filter(x => x.status === 'completed');
  const planned = s.expeditions.filter(x => x.status === 'planned').sort((a, b) => a.start_date.localeCompare(b.start_date));
  const trips = completed.length ? completed : planned.slice(0, 1);
  const expeditions: BookExpedition[] = trips.map(x => {
    const nights = expeditionNights(x);
    const end = parseISODate(x.end_date);
    const mine = s.memberships.find(m => m.expedition_id === x.id);
    return {
      id: x.id, name: x.name, location: x.location, start: x.start_date, end: x.end_date, days: nights + 1, nights,
      completed: x.status === 'completed', notEnded: !!end && end > today,
      purpose: x.purpose, itinerary: x.itinerary ?? [],
      validator: { name: x.validator_name, title: x.validator_title, contact: x.validator_contact },
      reflection: (mine ? mine.reflection : x.reflection) ?? null,
    };
  });

  const validators: BookValidator[] = [
    ...s.activities.filter(a => (hoursByAct.get(a.id) ?? 0) > 0).map(a => ({
      for: a.name, area: AREAS.find(x => x.key === a.area)?.name ?? a.area, archived: a.archived, hours: round1(hoursByAct.get(a.id)!),
      name: a.validator_name, title: a.validator_title, contact: a.validator_contact, email: a.validator_email,
      complete: !!(a.validator_name && a.validator_title && (a.validator_contact || a.validator_email)),
    })),
    ...expeditions.map(x => ({
      for: x.name, area: 'Expedition / Exploration', archived: false, hours: null,
      name: x.validator.name, title: x.validator.title, contact: x.validator.contact, email: null,
      complete: !!(x.validator.name && x.validator.title && x.validator.contact),
    })),
  ];

  return {
    level: target,
    draft: openItems.length > 0,
    openItems,
    participant: { name: p.display_name, email, birthday: p.birthday, school: p.school, registered: p.registered_on, deadline: t.deadline },
    advisor: { name: p.advisor_name, email: p.advisor_email },
    goals, areas, expeditions, validators,
  };
}
