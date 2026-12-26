import { describe, expect, it } from 'vitest';
import { bookModel } from '../../src/book';
import { levelById } from '../../src/data';
import { recordBookSections, timeline } from '../../src/derive';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

const build = (s = completeSnapshot()) => {
  const t = timeline(s.profile);
  return bookModel(s, levelById(s.profile.target_level), t, 'sam@example.org');
};

describe('record book: a complete record', () => {
  const m = build();

  it('is not a draft and has no open items', () => {
    expect(m.openItems).toEqual([]);
    expect(m.draft).toBe(false);
  });

  it('carries the participant details and advisor', () => {
    expect(m.participant).toMatchObject({ name: 'Sam Rivera', email: 'sam@example.org', school: 'Lincoln High School' });
    expect(m.advisor.name).toBe('Dr. Ada Okafor');
  });

  it('lists every version of a revised goal, each with its own signature', () => {
    const vps = m.goals.find(g => g.area === 'vps')!.goal!;
    expect(vps.version).toBe(2);
    expect(vps.versions.map(v => v.v)).toEqual([2, 1]);
    expect(vps.versions.every(v => v.signoff?.kind === 'email')).toBe(true);
    expect(vps.signoff).toMatchObject({ kind: 'email', name: 'Ada Okafor' });
  });

  it('marks a goal signed without an approval as self-reported', () => {
    expect(m.goals.find(g => g.area === 'exp')!.goal!.signoff).toEqual({ kind: 'self' });
  });

  it('includes archived activities that have hours', () => {
    const vps = m.areas.find(a => a.key === 'vps')!;
    expect(vps.rows.filter(r => r.archived)).toHaveLength(9);
    expect(vps.total).toBe(62);
    expect(m.validators.find(v => v.for === 'Library homework club')).toMatchObject({ archived: true, hours: 18 });
  });

  it('marks entries validated without an approval as self-reported', () => {
    const rows = m.areas.flatMap(a => a.rows);
    expect(rows.filter(r => r.approval.kind === 'self')).toHaveLength(3);
    expect(rows.find(r => r.approval.kind === 'approved')!.approval).toMatchObject({ name: expect.any(String), at: expect.any(String) });
  });

  it('logs sessions oldest first, with months ticked per year', () => {
    const pd = m.areas.find(a => a.key === 'pd')!;
    expect([...pd.rows].map(r => r.date)).toEqual([...pd.rows].map(r => r.date).sort());
    expect(pd.monthCount).toBe(pd.months.reduce((n, y) => n + y.active.filter(Boolean).length, 0));
    expect(pd.monthCount).toBeGreaterThan(5);
  });

  it('takes the reflection from the participant’s own membership', () => {
    expect(m.expeditions).toHaveLength(1);
    expect(m.expeditions[0]).toMatchObject({ completed: true, notEnded: false, days: 3, nights: 2 });
    expect(m.expeditions[0].reflection).toMatch(/tide table/);
  });

  it('counts a validator reachable only by email as complete', () => {
    expect(m.validators.every(v => v.complete)).toBe(true);
  });
});

describe('record book: an incomplete record', () => {
  const m = build(incompleteSnapshot());

  it('is a draft and lists what is open', () => {
    expect(m.draft).toBe(true);
    expect(m.openItems).toEqual(expect.arrayContaining([
      'Written goals: Personal Development goal v1 was returned by your advisor',
      'Written goals: Expedition / Exploration goal not written',
      'Voluntary Public Service log: 391 h short of the 400 h minimum',
      'Personal Development log: Learning Spanish has no validator',
    ]));
  });

  it('marks unsigned goals as drafts and missing goals as missing', () => {
    expect(m.goals.find(g => g.area === 'vps')!.goal).toMatchObject({ draft: true, signoff: null });
    expect(m.goals.find(g => g.area === 'pf')!.goal).toBeNull();
  });

  it('shows each entry’s approval state', () => {
    const kinds = m.areas.find(a => a.key === 'vps')!.rows.map(r => r.approval.kind);
    expect(kinds).toEqual(['approved', 'approved', 'returned', 'sent', 'logged']);
    const returned = m.areas.find(a => a.key === 'vps')!.rows[2].approval;
    expect(returned).toMatchObject({ kind: 'returned', name: 'Priya Natarajan', note: expect.stringMatching(/paid shift/) });
    expect(m.areas.find(a => a.key === 'vps')!.validated).toBe(3.5);
  });

  it('prints the next planned trip when nothing is completed', () => {
    expect(m.expeditions[0]).toMatchObject({ name: 'Yosemite backpacking', completed: false, notEnded: true });
  });

  it('flags validators with missing details', () => {
    expect(m.validators.find(v => v.for === 'Learning Spanish')).toMatchObject({ name: null, complete: false });
    expect(m.validators.find(v => v.for === 'Swimming')).toMatchObject({ complete: false });
  });
});

describe('record book checklist', () => {
  it('counts hours on archived activities in the area sections', () => {
    const s = completeSnapshot();
    const sections = recordBookSections(s, levelById('sc'), timeline(s.profile));
    expect(sections.find(x => x.n === '03')!.sub).toMatch(/^62 of 60 h/);
    expect(sections.find(x => x.n === '03')!.sub).toMatch(/2 activities/);
  });
});
