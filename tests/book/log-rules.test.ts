// Duration and daily-total rules shared by the Log screen and the entry editor.
import { describe, expect, it } from 'vitest';
import { minsToHours, sessionWarnings, timeline, type Snapshot } from '../../src/derive';
import { fmtMins } from '../../src/components/ui';
import { completeSnapshot } from '../print/fixtures';

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const D = day(1);
const snap = (hours: number[]): Snapshot => {
  const s = completeSnapshot();
  const keep = s.entries.filter(e => e.date !== D);
  const extra = hours.map((h, i) => ({ ...s.entries[0], id: 'x' + i, date: D, hours: h }));
  return { ...s, entries: [...keep, ...extra] };
};
const check = (s: Snapshot, mins: number, editing?: string) => sessionWarnings(s, timeline(s.profile), D, mins, editing);
const texts = (w: { text: string; block: boolean }[]) => w.map(x => `${x.block ? 'BLOCK' : 'warn'}: ${x.text}`);

describe('duration', () => {
  it('any number of minutes from 1 to 24 h', () => {
    expect(check(snap([]), 1)).toEqual([]);
    expect(check(snap([]), 47)).toEqual([]);
    expect(texts(check(snap([]), 0))).toEqual(['BLOCK: Enter how long the session was.']);
    expect(texts(check(snap([]), NaN))).toEqual(['BLOCK: Enter how long the session was.']);
    expect(texts(check(snap([]), 24 * 60 + 1))[0]).toMatch(/BLOCK: One session can’t be longer than 24 hours/);
  });
  it('stores hours to two decimals and shows minutes plainly', () => {
    expect(minsToHours(20)).toBe(0.33);
    expect(minsToHours(90)).toBe(1.5);
    expect([45, 60, 80, 600].map(fmtMins)).toEqual(['45 min', '1 h', '1 h 20 min', '10 h']);
  });
});

describe('daily total', () => {
  it('nothing below 12 h, a warning above 12, a block above 24', () => {
    expect(check(snap([6]), 6 * 60)).toEqual([]);
    expect(texts(check(snap([6]), 7 * 60))).toEqual([expect.stringMatching(/^warn: With 6 h already logged on .*, this session makes 13 h that day\. More than 12 hours/)]);
    expect(check(snap([20]), 4 * 60)).toEqual([expect.objectContaining({ block: false })]);
    expect(texts(check(snap([20]), 5 * 60))).toEqual([expect.stringMatching(/^BLOCK: With 20 h already logged on .*, this session makes 25 h that day\. One day can’t hold more than 24 hours/)]);
  });
  it('a single long session warns without mentioning other entries', () => {
    expect(texts(check(snap([]), 13 * 60))).toEqual([expect.stringMatching(/^warn: This session is 13 h\. More than 12 hours/)]);
  });
  it('the entry being edited is not counted twice', () => {
    expect(texts(check(snap([20]), 22 * 60, 'x0'))).toEqual([expect.stringMatching(/^warn: This session is 22 h\./)]);
    expect(texts(check(snap([0.78, 10]), 10 * 60, 'x1'))).toEqual([]);  // the reported case: 10.78 h, editing the 10 h entry
  });
});
