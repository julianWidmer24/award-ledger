// Log hours rules (SPEC §5 and the Phase 3 "done" list): minutes to hours, what blocks Save and
// what only warns, which field each message sits next to, and the starting area and activity.
import { describe, expect, it } from 'vitest';
import { minsToHours, timeline, type LogForm, type Snapshot } from '../../src/derive';
import { activitiesFor, defaultArea, freshLogForm, logDates, placeWarnings, type LogField } from '../../src/homeModel';
import { fmtMins, stepDuration } from '../../src/components/ui';
import { toISODate, addDays } from '../../src/lib/dates';
import type { Entry } from '../../src/types';
import { completeSnapshot } from '../print/fixtures';

const base = completeSnapshot();
const t = timeline(base.profile);
const today = toISODate(t.today);
const form = (patch: Partial<LogForm> = {}): LogForm =>
  ({ area: 'vps', activityId: 'a1', date: today, mins: 60, desc: '', paid: false, privateBiz: false, ...patch });
const withEntries = (entries: Partial<Entry>[]): Snapshot => ({
  ...base,
  entries: entries.map((e, i) => ({ id: 'e' + i, user_id: 'u1', activity_id: 'a1', date: today, hours: 1, description: null, status: 'logged', approval_item_id: null, created_at: '2026-01-01T00:00:00Z', ...e }) as Entry),
});
/** Where each message landed, as { field: [block?, …] }, leaving out empty fields. */
const where = (f: LogForm, s: Snapshot = withEntries([])) => {
  const p = placeWarnings(f, s, t);
  const out: Partial<Record<LogField, boolean[]>> = {};
  for (const k of ['activity', 'date', 'time', 'checks'] as LogField[]) if (p[k].length) out[k] = p[k].map(w => w.block);
  return { fields: out, blocked: p.blocked };
};

describe('minutes are saved as hours to two decimals', () => {
  it('37 min is 0.62 h and 2 h 37 min is 2.62 h', () => {
    expect(minsToHours(37)).toBe(0.62);
    expect(minsToHours(157)).toBe(2.62);
  });
  it('writes amounts the way the Save button says them', () => {
    expect([37, 60, 90, 157, 240].map(fmtMins)).toEqual(['37 min', '1 h', '1 h 30 min', '2 h 37 min', '4 h']);
  });
});

describe('what blocks Save, and where the message sits', () => {
  it('a plain hour today saves with nothing to say', () => {
    expect(where(form())).toEqual({ fields: {}, blocked: false });
  });
  it('0 min and 24 h 1 min are blocked, next to Time', () => {
    expect(where(form({ mins: 0 }))).toEqual({ fields: { time: [true] }, blocked: true });
    expect(where(form({ mins: 24 * 60 + 1 }))).toEqual({ fields: { time: [true] }, blocked: true });
    expect(where(form({ mins: NaN }))).toEqual({ fields: { time: [true] }, blocked: true });
  });
  it('a day with 23 h already refuses 2 h more', () => {
    expect(where(form({ mins: 120 }), withEntries([{ hours: 23 }]))).toEqual({ fields: { time: [true] }, blocked: true });
  });
  it('more than 12 h in a day warns but still saves', () => {
    expect(where(form({ mins: 120 }), withEntries([{ hours: 11 }]))).toEqual({ fields: { time: [false] }, blocked: false });
  });
  it('a date before registration or in the future is blocked, next to Date', () => {
    const before = toISODate(addDays(t.registered, -1)), tomorrow = toISODate(addDays(t.today, 1));
    expect(where(form({ date: before }))).toEqual({ fields: { date: [true] }, blocked: true });
    expect(where(form({ date: tomorrow }))).toEqual({ fields: { date: [true] }, blocked: true });
    expect(where(form({ date: '' }))).toEqual({ fields: { date: [true] }, blocked: true });
  });
  it('paid work blocks in every area, next to the checkboxes', () => {
    expect(where(form({ paid: true }))).toEqual({ fields: { checks: [true] }, blocked: true });
    expect(where(form({ area: 'pd', activityId: 'a3', paid: true }))).toEqual({ fields: { checks: [true] }, blocked: true });
  });
  it('a private business blocks only for Public service', () => {
    expect(where(form({ privateBiz: true }))).toEqual({ fields: { checks: [true] }, blocked: true });
    expect(where(form({ area: 'pd', activityId: 'a3', privateBiz: true }))).toEqual({ fields: {}, blocked: false });
  });
  it('no validator warns but saves, next to Activity', () => {
    const s = { ...withEntries([]), activities: base.activities.map(a => a.id === 'a1' ? { ...a, validator_name: null } : a) };
    expect(where(form(), s)).toEqual({ fields: { activity: [false] }, blocked: false });
  });
  it('no activity in the area blocks, next to Activity', () => {
    expect(where(form({ activityId: '' }))).toEqual({ fields: { activity: [true] }, blocked: true });
  });
  it('several problems each go to their own field', () => {
    const r = where(form({ paid: true, mins: 0, date: toISODate(addDays(t.today, 1)) }));
    expect(r).toEqual({ fields: { date: [true], time: [true], checks: [true] }, blocked: true });
  });
  it('places every message logWarnings gives, none lost and none doubled', () => {
    const f = form({ paid: true, privateBiz: true, mins: 0, activityId: '' });
    const p = placeWarnings(f, base, t);
    expect(p.activity.length + p.date.length + p.time.length + p.checks.length).toBe(4);
  });
});

describe('where the form starts', () => {
  it('starts on the area of the last entry, or Public service with none', () => {
    expect(defaultArea(base)).toBe('pd');   // the fixture's newest entry is guitar
    expect(defaultArea({ ...base, entries: [] })).toBe('vps');
  });
  it('lists active activities, most recently used first, and picks that one', () => {
    const s = withEntries([{ activity_id: 'a1', date: toISODate(addDays(t.today, -5)) }]);
    const extra = { ...base.activities[0], id: 'a9', name: 'Beach cleanup', created_at: '2026-01-01T00:00:00Z' };
    const s2: Snapshot = { ...s, activities: [extra, ...s.activities], entries: [...s.entries, { ...s.entries[0], id: 'e9', activity_id: 'a9', date: today }] };
    expect(activitiesFor(s2, 'vps').map(a => a.id)).toEqual(['a9', 'a1']);   // a2 is archived
    expect(freshLogForm(s2, t, 'vps')).toMatchObject({ area: 'vps', activityId: 'a9', date: today, mins: 60, paid: false, privateBiz: false });
  });
  it('leaves the activity empty when the area has none', () => {
    expect(freshLogForm({ ...base, activities: [] }, t).activityId).toBe('');
  });
  it('offers yesterday only from the registration date on', () => {
    expect(logDates(t)).toMatchObject({ today, max: today, min: toISODate(t.registered), yesterdayOk: true });
    const fresh = timeline({ ...base.profile, registered_on: today });
    expect(logDates(fresh).yesterdayOk).toBe(false);
  });
});

describe('the minus and plus buttons', () => {
  it('step minutes by 5 to the next multiple, carrying into hours', () => {
    expect(stepDuration(157, 'm', 1)).toBe(160);
    expect(stepDuration(157, 'm', -1)).toBe(155);
    expect(stepDuration(55, 'm', 1)).toBe(60);
    expect(stepDuration(60, 'm', -1)).toBe(55);
    expect(stepDuration(0, 'm', -1)).toBe(0);
  });
  it('step hours by one and keep the minutes, between 0 and 24', () => {
    expect(stepDuration(157, 'h', 1)).toBe(217);
    expect(stepDuration(37, 'h', -1)).toBe(37);
    expect(stepDuration(24 * 60, 'h', 1)).toBe(24 * 60);
  });
  it('start from zero when the boxes are empty', () => {
    expect(stepDuration(NaN, 'm', 1)).toBe(5);
    expect(stepDuration(NaN, 'h', 1)).toBe(60);
  });
});
