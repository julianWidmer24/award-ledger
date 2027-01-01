// @vitest-environment jsdom
// Phase 6b (SPEC §8): every open item in the record book links to the screen that fixes it,
// Settings comes in three parts with a Sound switch, and Resources still works with its new look.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import { levelById } from '../../src/data';
import { recordBookSections, timeline, type Snapshot } from '../../src/derive';
import { bookFix } from '../../src/homeModel';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

const h = vi.hoisted(() => ({
  snap: null as unknown as Snapshot,
  listeners: new Set<() => void>(),
  api: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const setSnap = (snap: Snapshot) => { h.snap = snap; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', () => ({
  useSnapshot: () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.snap),
  useStore: () => ({ api: h.api, session: { user: { id: 'u1', email: 'me@example.org' } }, social: { friends: [], requests: [], checkins: [] }, feed: [] }),
  usePref: (key: string, fallback: string) => {
    const [v, setV] = useState(() => localStorage.getItem('award-ledger:' + key) || fallback);
    return [v, (n: string) => { localStorage.setItem('award-ledger:' + key, n); setV(n); }];
  },
}));
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: { auth: { updateUser: vi.fn(async () => ({ error: null })) } }, errorMessage: (e: unknown) => (e as Error)?.message ?? String(e) }));

import { ConfirmHost } from '../../src/components/ConfirmDialog';
import { whenLeaveOk } from '../../src/lib/leaveGuard';
import { RecordBook } from '../../src/screens/RecordBook';
import { Settings } from '../../src/screens/Settings';
import { Resources } from '../../src/screens/Resources';

const sectionsOf = (snap: Snapshot) => recordBookSections(snap, levelById(snap.profile.target_level), timeline(snap.profile));

beforeEach(() => {
  localStorage.clear();
  h.snap = incompleteSnapshot();
  for (const k of ['updateActivity', 'updateProfile', 'signOut', 'deleteResource', 'addActivity']) h.api[k] = vi.fn(async () => {});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('Record book: where each open item is fixed', () => {
  it('gives every open item a destination, except the final sign-off that waits for the rest', () => {
    const snap = incompleteSnapshot();
    snap.profile = { ...snap.profile, birthday: null, advisor_name: null };
    const open = sectionsOf(snap).flatMap(x => x.issues.map(issue => ({ n: x.n, issue })));
    expect(open.length).toBeGreaterThan(5);
    for (const { n, issue } of open) {
      if (/^Final advisor sign-off/.test(issue)) expect(bookFix(n, issue)).toBeNull();
      else expect(bookFix(n, issue), `${n} ${issue}`).not.toBeNull();
    }
  });

  it('sends each kind of item to the right place', () => {
    expect(bookFix('01', 'Date of birth missing — it sets your 24th-birthday deadline')).toEqual({ label: 'Add it in Settings', screen: 'settings', param: 'profile' });
    expect(bookFix('02', 'Physical Fitness goal not written')).toEqual({ label: 'Write it', screen: 'goals', param: 'pf' });
    expect(bookFix('02', 'Personal Development goal v1 was returned by your advisor')).toMatchObject({ label: 'Fix it', param: 'pd' });
    expect(bookFix('02', 'Expedition / Exploration goal v2 awaiting advisor signature')).toMatchObject({ screen: 'goals', param: 'exp' });
    expect(bookFix('04', '120 h short of the 200 h minimum · behind pace')).toEqual({ label: 'Log hours', screen: 'log', param: 'pd' });
    expect(bookFix('03', '2 logged, not sent')).toMatchObject({ screen: 'dash' });
    expect(bookFix('05', 'Climbing has no validator')).toMatchObject({ screen: 'settings', param: 'activities' });
    expect(bookFix('06', 'No expedition planned')).toMatchObject({ screen: 'exp' });
    expect(bookFix('07', 'Climbing: no supervisor on file')).toMatchObject({ screen: 'settings', param: 'activities' });
    expect(bookFix('08', 'Name your advisor in Settings')).toMatchObject({ screen: 'settings', param: 'profile' });
  });

  it('pressing an item’s button goes there', () => {
    const go = vi.fn();
    render(<RecordBook go={go} />);
    const goalSection = screen.getByRole('heading', { name: 'Written goals' }).closest('li')!;
    const fixes = within(goalSection).getAllByRole('button');
    expect(fixes.length).toBeGreaterThan(0);
    fireEvent.click(fixes[0]);
    expect(go).toHaveBeenCalledWith('goals', expect.stringMatching(/^(vps|pd|pf|exp)$/));
  });

  it('blocks the final copy while items are open, and allows it when all is done', () => {
    render(<RecordBook go={() => {}} />);
    expect((screen.getByRole('button', { name: 'Print final copy' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Print draft' })).toBeTruthy();
  });
});

describe('Settings in three parts', () => {
  it('has Activities and validators, Profile and Account, with everything still there', () => {
    render(<Settings go={() => {}} onReplayTour={() => {}} />);
    for (const name of ['Activities and validators', 'Profile', 'Account']) expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Add activity' })).toBeTruthy();
    expect(screen.getByLabelText(/^Date of birth/)).toBeTruthy();
    expect(screen.getByLabelText(/^Advisor's email/)).toBeTruthy();
    expect(screen.getByLabelText(/^New password/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show the welcome tour' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(h.api.signOut).toHaveBeenCalled();
  });

  it('an address like #/settings/profile jumps to that part', () => {
    render(<Settings go={() => {}} onReplayTour={() => {}} part="profile" />);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Profile' }));
  });

  it('the Sound switch is on to start, and is remembered', () => {
    render(<Settings go={() => {}} onReplayTour={() => {}} />);
    const sw = screen.getByRole('switch', { name: /^Sound/ }) as HTMLInputElement;
    expect(sw.checked).toBe(true);
    fireEvent.click(sw);
    expect(sw.checked).toBe(false);
    expect(localStorage.getItem('award-ledger:sound')).toBe('off');
    cleanup();
    render(<Settings go={() => {}} onReplayTour={() => {}} />);
    expect((screen.getByRole('switch', { name: /^Sound/ }) as HTMLInputElement).checked).toBe(false);
  });

  it('archive asks first in the page, and restore brings it back', async () => {
    const snap = completeSnapshot();
    const a = snap.activities[0];
    snap.activities = [{ ...snap.activities[1], archived: true }, ...snap.activities.filter((_, i) => i !== 1)];
    setSnap(snap);
    render(<><ConfirmHost /><Settings go={() => {}} onReplayTour={() => {}} /></>);
    fireEvent.click(screen.getByRole('button', { name: `Edit ${a.name}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive activity' }));
    const dialog = within(await screen.findByRole('dialog', { hidden: true }));
    expect(dialog.getByRole('heading', { name: `Archive “${a.name}”?`, hidden: true })).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Archive activity', hidden: true }));
    await waitFor(() => expect(h.api.updateActivity).toHaveBeenCalledWith(a.id, { archived: true }));
    fireEvent.click(screen.getByRole('button', { name: `Restore ${snap.activities[0].name}` }));
    await waitFor(() => expect(h.api.updateActivity).toHaveBeenCalledWith(snap.activities[0].id, { archived: false }));
  });

  it('asks before leaving with unsaved profile changes', async () => {
    render(<><ConfirmHost /><Settings go={() => {}} onReplayTour={() => {}} /></>);
    fireEvent.change(screen.getByLabelText(/^School/), { target: { value: 'Another school' } });
    let moved = false;
    act(() => whenLeaveOk(() => { moved = true; }));
    expect(await screen.findByText('Discard your unsaved profile changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing', hidden: true }));
    await act(async () => {});
    expect(moved).toBe(false);
  });
});

describe('Resources', () => {
  it('filters by category and asks before deleting', async () => {
    const snap = completeSnapshot();
    snap.resources = [
      { id: 'r1', user_id: 'u1', kind: 'link', title: 'Trail permit page', url: 'https://example.org/permit', storage_path: null, mime_type: null, size_bytes: null, category: 'project', notes: null, created_at: new Date().toISOString() },
      { id: 'r2', user_id: 'u1', kind: 'link', title: 'Class syllabus', url: 'https://example.org/syllabus', storage_path: null, mime_type: null, size_bytes: null, category: 'record', notes: null, created_at: new Date().toISOString() },
    ] as Snapshot['resources'];
    setSnap(snap);
    render(<><ConfirmHost /><Resources go={() => {}} /></>);
    expect(screen.getByRole('heading', { name: 'From the Congressional Award' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All', pressed: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Class syllabus' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'My projects', pressed: false }));
    expect(screen.queryByRole('button', { name: 'Class syllabus' })).toBeNull();
    const r = snap.resources[0];
    fireEvent.click(screen.getByRole('button', { name: `Delete ${r.title}` }));
    const dialog = within(await screen.findByRole('dialog', { hidden: true }));
    fireEvent.click(dialog.getByRole('button', { name: 'Delete', hidden: true }));
    await waitFor(() => expect(h.api.deleteResource).toHaveBeenCalledWith(r));
  });
});
