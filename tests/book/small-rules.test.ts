// Profile dates, web addresses, completed trips, and editing on a day already over 24 hours.
import { describe, expect, it } from 'vitest';
import { dateProblems, editedHours, expeditionEnded, sessionWarnings, timeline, type Snapshot } from '../../src/derive';
import { normalizeUrl } from '../../src/lib/url';
import { completeSnapshot } from '../print/fixtures';

const today = new Date(2026, 11, 26);
const dates = (birthday: string, registered: string) => dateProblems(birthday, registered, today);

describe('birth and registration dates', () => {
  it('needs both', () => {
    expect(dates('', '')).toEqual(['Enter your date of birth.', 'Enter the date you registered with the Congressional Award program.']);
  });
  it('refuses anyone who has turned 24, including today', () => {
    expect(dates('2002-12-26', '2020-01-01')[0]).toMatch(/24th birthday/);
    expect(dates('2002-12-27', '2020-01-01')).toEqual([]);
  });
  it('refuses registering before 13½', () => {
    expect(dates('2012-03-10', '2025-09-09')).toEqual([expect.stringMatching(/at least 13½.*10 Sep 2025 or later/)]);
    expect(dates('2012-03-10', '2025-09-10')).toEqual([]);
    expect(dates('2010-08-31', '2024-02-29')).toEqual([]);  // no 31 Feb: the month's last day counts
  });
  it('refuses future dates and registering before birth', () => {
    expect(dates('2027-01-01', '2026-01-01')[0]).toMatch(/Date of birth cannot be in the future/);
    expect(dates('2008-01-01', '2026-12-27')).toEqual(['Registration date cannot be in the future.']);
    expect(dates('2008-01-01', '2007-01-01')).toEqual(['Registration date is before your birthday.']);
  });
});

describe('web addresses', () => {
  it('accepts real ones, adding https:// when missing', () => {
    expect(normalizeUrl(' recreation.gov/permits/1?a=b ')).toBe('https://recreation.gov/permits/1?a=b');
    expect(normalizeUrl('http://example.org/a')).toBe('http://example.org/a');
    expect(normalizeUrl('https://münchen.de')).toBe('https://xn--mnchen-3ya.de/');
  });
  it.each(['', 'not a url', 'hello', 'https://', 'https://hello', 'javascript:alert(1)', 'ftp://example.org', 'me@example.org', 'a..com', '.com'])('refuses %j', v => {
    expect(normalizeUrl(v)).toBeNull();
  });
});

it('a trip has ended from its last day on', () => {
  expect(expeditionEnded('2026-12-25', today)).toBe(true);
  expect(expeditionEnded('2026-12-26', today)).toBe(true);
  expect(expeditionEnded('2026-12-27', today)).toBe(false);
  expect(expeditionEnded('', today)).toBe(false);
});

describe('editing on a day already over 24 h', () => {
  const d = new Date(); d.setDate(d.getDate() - 2);
  const D = d.toISOString().slice(0, 10);
  const base = completeSnapshot();
  const s: Snapshot = { ...base, entries: [20, 10].map((hours, i) => ({ ...base.entries[0], id: 'x' + i, date: D, hours })) };
  const blocks = (mins: number, id?: string) => sessionWarnings(s, timeline(s.profile), D, mins, id).some(w => w.block);
  it('allows the same or fewer hours, with a warning', () => {
    expect(blocks(600, 'x1')).toBe(false);
    expect(blocks(480, 'x1')).toBe(false);
    expect(sessionWarnings(s, timeline(s.profile), D, 480, 'x1')[0].text).toMatch(/still over 24 hours/);
  });
  it('still refuses more hours or a new session', () => {
    expect(blocks(601, 'x1')).toBe(true);
    expect(blocks(30)).toBe(true);
  });
  it('an untouched duration keeps the stored hours', () => {
    expect(editedHours(20, 0.34)).toBe(0.34);
    expect(editedHours(21, 0.34)).toBe(0.35);
  });
});
