// Phase 4: the app's reading of sharing keys matches the server's.
import { describe, expect, it } from 'vitest';
import { SHARE, shareOn } from '../../src/data';
import { gettingStarted } from '../../src/derive';
import { completeSnapshot } from '../print/fixtures';

describe('shareOn', () => {
  it('treats a missing key like the server does', () => {
    expect(Object.fromEntries(SHARE.map(([k]) => [k, shareOn({}, k)])))
      .toEqual({ hours: true, target: true, week: true, activities: false, goals: false, logs: false });
  });
  it('an explicit value always wins', () => {
    expect(shareOn({ goals: true, hours: false }, 'goals')).toBe(true);
    expect(shareOn({ goals: true, hours: false }, 'hours')).toBe(false);
  });
});

it('the getting-started checklist no longer claims nothing else is shared', () => {
  const why = gettingStarted(completeSnapshot(), 0).find(x => x.id === 'friend')!.why;
  expect(why).not.toMatch(/Nothing else is shared/);
  expect(why).toMatch(/Goals, your log and activity names stay private unless you turn them on/);
});
