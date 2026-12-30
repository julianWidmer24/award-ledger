// Home screen numbers (src/homeModel.ts): headline rounding, fireflies per level, and the
// redesign's "done" check: the same numbers as the old dashboard for the same account.
import { describe, expect, it } from 'vitest';
import { LEVELS, levelById, type AreaKey, type LevelId } from '../../src/data';
import { areaProgress, hoursByArea, ladder, timeline, type Snapshot } from '../../src/derive';
import { fireflyCaption, fireflyGlow, fmtHours, headline, hoursPerFirefly, jars, levelCard, litFireflies, pillText } from '../../src/homeModel';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

const hours = (vps: number, pd: number, pf: number): Record<AreaKey, number> => ({ vps, pd, pf });
const at = (s: Snapshot, level: LevelId): Snapshot => ({ ...s, profile: { ...s.profile, target_level: level } });

describe('headline', () => {
  const bm = levelById('bm');  // 100 / 50 / 50

  it('reads like the design: hours in, hours to go', () => {
    expect(headline(hours(30, 12, 18), bm).text).toBe('60 hours in, 140 to go');
  });

  it('rounds hours in down and hours to go up, so neither overstates', () => {
    // 59.9 in: 59 in (not 60), 140.1 to go: 141 (not 140)
    expect(headline(hours(29.9, 12, 18), bm)).toMatchObject({ hoursIn: 59, toGo: 141 });
    expect(headline(hours(30.5, 12.5, 18.5), bm)).toMatchObject({ hoursIn: 61, toGo: 139 });
  });

  it('does not let float noise move the rounding', () => {
    expect(headline(hours(0.1 + 0.2, 0, 0), levelById('bc'))).toMatchObject({ hoursIn: 0, toGo: 60 });
    expect(headline(hours(29.999999999999996, 15, 15), levelById('bc'))).toMatchObject({ hoursIn: 60, toGo: 0, allHoursDone: true });
  });

  it('only counts what is left: extra hours in one area do not cover another', () => {
    // 150 service is 50 more than needed, but personal and fitness still need 50 each.
    expect(headline(hours(150, 0, 0), bm)).toMatchObject({ hoursIn: 150, toGo: 100 });
  });

  it('says "All N hours done" when nothing is left', () => {
    expect(headline(hours(100, 50, 50), bm).text).toBe('All 200 hours done');
    expect(headline(hours(400, 250, 200), levelById('gm')).text).toBe('All 800 hours done');
  });

  it('uses "hour" for exactly one', () => {
    expect(headline(hours(1, 0, 0), bm).text).toBe('1 hour in, 199 to go');
  });
});

describe('fireflies', () => {
  it('one firefly is a tenth of what the chosen level asks for', () => {
    expect(LEVELS.map(l => hoursPerFirefly(l.vps))).toEqual([3, 6, 9, 10, 20, 40]);
    expect(LEVELS.map(l => hoursPerFirefly(l.pd))).toEqual([1.5, 3, 4.5, 5, 10, 20]);
  });

  it('lights one firefly per whole tenth', () => {
    expect(litFireflies(0)).toBe(0);
    expect(litFireflies(0.099)).toBe(0);
    expect(litFireflies(0.1)).toBe(1);
    expect(litFireflies(0.3)).toBe(3);         // 0.3 * 10 is 2.9999999999999996 in floating point
    expect(litFireflies(0.7)).toBe(7);
    expect(litFireflies(1)).toBe(10);
    expect(litFireflies(1.4)).toBe(10);
  });

  it('writes the caption with the level\'s firefly size', () => {
    expect(fireflyCaption(30 / 100, 100)).toBe('3 of 10 fireflies, 10 hours each');
    expect(fireflyCaption(12 / 50, 50)).toBe('2 of 10 fireflies, 5 hours each');
    expect(fireflyCaption(0, 15)).toBe('0 of 10 fireflies, 1.5 hours each');
    expect(fireflyCaption(100 / 400, 400)).toBe('2 of 10 fireflies, 40 hours each');
  });

  it('glows the firefly being earned faintly and leaves the rest dark', () => {
    const g = fireflyGlow(0.25);
    expect(g.slice(0, 2)).toEqual([1, 1]);
    expect(g[2]).toBeCloseTo(0.45);
    expect(g.slice(3)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(fireflyGlow(1)).toEqual(Array(10).fill(1));
  });
});

describe('formatting', () => {
  it('shows at most one decimal and no trailing .0', () => {
    expect(['30', '12.5', '0', '1.5', '20.8']).toEqual([30, 12.5, 0, 1.5, 20.78].map(fmtHours));
    expect(fmtHours(-0)).toBe('0');
  });
});

// The redesign spec's check: "Numbers match the old dashboard for the same account,
// at Bronze Certificate, Bronze Medal and Gold Medal." The old dashboard printed
// areaProgress() directly: done, req, remaining, paceLabel, pace and need to one decimal, eta.
describe.each(['bc', 'bm', 'gm'] as LevelId[])('same numbers as the old dashboard at %s', level => {
  for (const [who, make] of [['complete record', completeSnapshot], ['incomplete record', incompleteSnapshot]] as const) {
    it(who, () => {
      const s = at(make(), level);
      const target = levelById(level), t = timeline(s.profile);
      const old = areaProgress(s, target, t);
      const now = jars(s, target, t);
      expect(now.map(j => j.key)).toEqual(old.map(a => a.key));
      now.forEach((j, i) => {
        const a = old[i];
        expect(Number(j.done)).toBe(a.done);
        expect(Number(j.req)).toBe(a.req);
        expect(j.note).toBe(a.remaining === 0 ? 'All done' : `${a.remaining} to go`);
        expect(j.pct).toBe(a.pct);
        expect(j.paceLabel).toBe(a.paceLabel);
        expect(j.onPace).toBe(a.onPace);
        expect(Number(j.perWeekNow)).toBe(Number(a.pace.toFixed(1)));
        expect(Number(j.perWeekNeeded)).toBe(Number(a.need.toFixed(1)));
        expect(j.eta).toBe(a.eta);
        expect(j.caption).toContain(`${hoursPerFirefly(a.req)} hour`);
      });

      // The headline agrees with the per-area numbers.
      const h = headline(hoursByArea(s), target);
      const sumRemaining = old.reduce((n, a) => n + a.remaining, 0);
      expect(h.toGo).toBe(Math.max(0, Math.ceil(sumRemaining - 1e-9)));
      expect(h.hoursIn).toBe(Math.floor(old.reduce((n, a) => n + a.done, 0) + 1e-9));

      // The pill and level card celebrate only what ladder() says is earned.
      const earned = ladder(s, t).find(l => l.id === level)!.earned;
      const card = levelCard(s, target, t);
      expect(card.earned).toBe(earned);
      expect(pillText(target, card.earned)).toBe(earned ? `Every requirement met for the ${target.name}` : `Working toward the ${target.name}`);
    });
  }
});

describe('level card', () => {
  it('lists hours left per area, the expedition, and the earliest date', () => {
    const s = at(incompleteSnapshot(), 'bm');
    const t = timeline(s.profile);
    const c = levelCard(s, levelById('bm'), t);
    expect(c.earned).toBe(false);
    expect(c.hoursLeft).toMatch(/^[\d.]+ public service, [\d.]+ personal development and [\d.]+ physical fitness$/);
    expect(c.expedition).toEqual({ needed: '1 overnight', met: false });
    expect(c.gateText).toMatch(/cannot be awarded before/);
  });

  it('when the hours are done but the level is not earned, says what is still missing instead of celebrating', () => {
    // The complete record has 62 / 32 / 32 hours and a 3-day trip: Silver Certificate (60 / 30 / 30,
    // 2 days, no time gate) is earned.
    const s = at(completeSnapshot(), 'sc');
    const t = timeline(s.profile);
    const won = levelCard(s, levelById('sc'), t);
    expect(won).toMatchObject({ earned: true, hoursLeft: null, title: "You've met every requirement for the Silver Certificate" });

    // Same hours with no trip: every hour is in, but the level is not earned, so no celebration.
    const noTrip: Snapshot = { ...s, expeditions: [] };
    const c = levelCard(noTrip, levelById('sc'), t);
    expect(c).toMatchObject({ earned: false, hoursLeft: null, title: 'Silver Certificate', expedition: { needed: '2 days', met: false } });
    expect(pillText(levelById('sc'), c.earned)).toBe('Working toward the Silver Certificate');
    expect(headline(hoursByArea(noTrip), levelById('sc')).text).toBe('All 120 hours done');
  });
});
