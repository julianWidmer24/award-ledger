// @vitest-environment jsdom
// Phase 5's "done" check: a new account goes through the welcome tour and reaches its first saved
// hours, in a pretend browser with a pretend store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import type { Snapshot } from '../../src/derive';
import { toISODate } from '../../src/lib/dates';
import { completeSnapshot } from '../print/fixtures';

const h = vi.hoisted(() => ({ snap: null as unknown as Snapshot, listeners: new Set<() => void>(), api: {} as Record<string, ReturnType<typeof vi.fn>> }));
const setSnap = (s: Snapshot) => { h.snap = s; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', () => ({
  useSnapshot: () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.snap),
  useStore: () => ({ api: h.api, session: { user: { id: 'u1', email: 'me@example.org' } }, social: { friends: [], requests: [], checkins: [] } }),
  usePref: (_k: string, fallback: string) => [fallback, () => {}],
}));
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: {}, errorMessage: (e: unknown) => (e as Error)?.message ?? String(e) }));

import { Onboarding } from '../../src/onboarding/Onboarding';
import { Dashboard } from '../../src/screens/Dashboard';

const daysAgo = (n: number) => toISODate(new Date(Date.now() - n * 864e5));

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  Element.prototype.scrollIntoView = () => {};
  window.scrollTo = (() => {}) as never;
  const s = completeSnapshot();
  setSnap({
    ...s, activities: [], entries: [], goals: [], expeditions: [], memberships: [], expeditionInvites: [], resources: [], approvals: [],
    profile: { ...s.profile, display_name: 'Sam Rivera', onboarded_at: null, birthday: null, registered_on: null, target_level: 'bc' },
  });
  h.api.updateProfile = vi.fn(async (p: object) => setSnap({ ...h.snap, profile: { ...h.snap.profile, ...p } }));
  h.api.addActivity = vi.fn(async (d: object) => {
    const a = { id: 'act1', user_id: 'u1', archived: false, created_at: new Date().toISOString(), validator_title: null, validator_email: null, validator_contact: null, ...d } as never;
    setSnap({ ...h.snap, activities: [...h.snap.activities, a] });
    return a;
  });
  h.api.addEntry = vi.fn(async (e: object) => {
    setSnap({ ...h.snap, entries: [{ id: 'e1', user_id: 'u1', status: 'logged', approval_item_id: null, description: null, created_at: new Date().toISOString(), ...e } as never, ...h.snap.entries] });
    return 'e1';
  });
});
afterEach(cleanup);

/** What App does: the tour until it is finished, then Home, with Log hours open if the tour asked. */
function FirstVisit() {
  const s = useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.snap);
  const [log, setLog] = useState(false);
  if (!s.profile.onboarded_at) return <Onboarding replay={false} onDone={to => setLog(to === 'log')} />;
  return <Dashboard go={() => {}} log={log ? {} : null} onCloseLog={() => setLog(false)} />;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('First visit: a new account reaches its first saved hours', () => {
  it('walks the tour, then logs the first hours', async () => {
    render(<FirstVisit />);
    expect(screen.getByRole('heading', { name: "Hi Sam. Here's how this works." })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/rings|ledger card|terracotta/i);
    press("Let's set up");

    // About you: both dates are needed before Continue works.
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Date of birth/), { target: { value: daysAgo(16 * 365) } });
    fireEvent.change(screen.getByLabelText(/^Program registration date/), { target: { value: daysAgo(30) } });
    press('Continue');
    await screen.findByRole('heading', { name: 'Which level are you aiming for?' });
    expect(h.api.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ registered_on: daysAgo(30) }));
    press('Continue');
    await screen.findByRole('heading', { name: 'What will you be logging?' });
    press('Continue');                                           // activities: optional, add it when logging
    await screen.findByRole('heading', { name: 'Working on it together' });
    press('Continue');
    await screen.findByRole('heading', { name: "You're set. Here's what to do first." });

    // The last step opens Log hours straight away.
    press('Log your first hours');
    const dialog = within(await screen.findByRole('dialog', { hidden: true }));
    expect(h.api.updateProfile).toHaveBeenLastCalledWith(expect.objectContaining({ onboarded_at: expect.any(String) }));
    expect(dialog.getByRole('heading', { name: 'Add your first activity' })).toBeTruthy();
    fireEvent.change(dialog.getByLabelText(/Activity name/), { target: { value: 'Animal shelter' } });
    fireEvent.change(dialog.getByLabelText('Validator name'), { target: { value: 'Jordan Lee' } });
    fireEvent.click(dialog.getByRole('button', { name: /Save activity|Add activity/ }));
    fireEvent.click(await dialog.findByRole('button', { name: '1 h' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Save 1 h' }));
    await screen.findByText(/Saved 1 h to Animal shelter/);
    expect(h.api.addEntry).toHaveBeenCalledWith(expect.objectContaining({ activity_id: 'act1', hours: 1 }));
  });

  it('the tour shows one jar that fills a little at each step', () => {
    render(<FirstVisit />);
    expect(document.querySelectorAll('.onboard-jar svg')).toHaveLength(1);
    const lift = () => document.querySelector('.onboard-jar [style*="translateY"]')?.getAttribute('style');
    const first = lift();
    press("Let's set up");
    expect(lift()).not.toBe(first);
  });
});
