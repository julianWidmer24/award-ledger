// @vitest-environment jsdom
// Phase 6a, the "must still work" items and the changes (SPEC §8): Goals one at a time on a phone,
// Mark completed on an ended trip, Friends on a phone (requests first, Manage friends, Copy), and a
// friend's profile saying calmly what is kept private.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import type { Snapshot } from '../../src/derive';
import { toISODate } from '../../src/lib/dates';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

type Social = { friends: Record<string, unknown>[]; requests: Record<string, unknown>[]; checkins: unknown[] };
const h = vi.hoisted(() => ({
  state: null as unknown as { snap: Snapshot; social: Social },
  listeners: new Set<() => void>(),
  api: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const set = (p: Partial<typeof h.state>) => { h.state = { ...h.state, ...p }; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', () => {
  const use = () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.state);
  return {
    useSnapshot: () => use().snap,
    useStore: () => ({ api: h.api, session: { user: { id: 'u1', email: 'me@example.org' } }, social: use().social, feed: [] }),
    usePref: (_k: string, f: string) => [f, () => {}],
  };
});
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: {}, errorMessage: (e: unknown) => (e as Error)?.message ?? String(e) }));

import { ConfirmHost } from '../../src/components/ConfirmDialog';
import { Goals } from '../../src/screens/Goals';
import { Expedition } from '../../src/screens/Expedition';
import { Friends } from '../../src/screens/Friends';
import { FriendProfileScreen } from '../../src/screens/FriendProfile';

const asPhone = (phone: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: phone && /max-width: (720|1000)px/.test(q), media: q, addEventListener() {}, removeEventListener() {} })) as never;
};
const day = (n: number) => toISODate(new Date(Date.now() + n * 864e5));
const friend = (id: string, name: string) => ({ friendship_id: 'fs-' + id, id, display_name: name, school: null, avatar_url: null, target_level: 'bm', registered_on: '2026-01-10', hours_vps: 10, hours_pd: 5, hours_pf: 5, week_hours: 2, last_logged: null, activity_names: null });

beforeEach(() => {
  asPhone(false);
  window.scrollTo = (() => {}) as never;
  h.state = { snap: incompleteSnapshot(), social: { friends: [friend('f1', 'Maya Chen'), friend('f2', 'Leo Park')], requests: [], checkins: [] } };
  for (const k of ['cancelApproval', 'saveGoal', 'loadFeed', 'expeditionMembers', 'removeFriend', 'respondRequest']) h.api[k] = vi.fn(async () => (k === 'expeditionMembers' ? [] : undefined));
  h.api.saveExpedition = vi.fn(async (x: { id: string }) => set({ snap: { ...h.state.snap, expeditions: h.state.snap.expeditions.map(e => (e.id === x.id ? { ...e, ...x } : e)) } }));
});
afterEach(cleanup);

describe('Goals', () => {
  it('on a phone shows the list first, opens one goal, and goes back', () => {
    asPhone(true);
    render(<><ConfirmHost /><Goals go={() => {}} /></>);
    expect(screen.getAllByRole('button', { pressed: false }).length + screen.getAllByRole('button', { pressed: true }).length).toBe(4);
    expect(screen.queryByLabelText('Title')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Personal Development/ }));
    expect(screen.getByLabelText('Title')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Physical Fitness/ })).toBeNull();     // one at a time
    fireEvent.click(screen.getByRole('button', { name: '← All goals' }));
    expect(screen.getByRole('button', { name: /Physical Fitness/ })).toBeTruthy();
  });

  it('a link to one goal opens it straight away on a phone', () => {
    asPhone(true);
    render(<Goals go={() => {}} area="pd" />);
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Hold a conversation in Spanish');
  });

  it('asks before throwing away unsaved changes', async () => {
    render(<><ConfirmHost /><Goals go={() => {}} area="vps" /></>);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Something new' } });
    fireEvent.click(screen.getByRole('button', { name: /Personal Development/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing', hidden: true }));
    await act(async () => {});
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Something new');
    fireEvent.click(screen.getByRole('button', { name: /Personal Development/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes', hidden: true }));
    await waitFor(() => expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Hold a conversation in Spanish'));
  });
});

describe('Expedition', () => {
  const withTrip = (end: string) => {
    const snap = completeSnapshot();
    snap.expeditions = snap.expeditions.map((x, i) => (i === 0 ? { ...x, status: 'planned', start_date: day(-6), end_date: end } : x));
    snap.expeditionInvites = [];
    set({ snap });
  };

  it('offers Mark completed on the trip page once it has ended, and sends only the status', async () => {
    withTrip(day(-1));
    render(<Expedition go={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark completed' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark completed' })).toBeNull());
    const sent = h.api.saveExpedition.mock.calls[0][0];
    expect(sent).toEqual({ id: expect.any(String), name: expect.any(String), start_date: day(-6), end_date: day(-1), status: 'completed' });
  });

  it('does not offer it before the last day', () => {
    withTrip(day(2));
    render(<Expedition go={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Mark completed' })).toBeNull();
  });

  it('on the last day itself says so', () => {
    withTrip(day(0));
    render(<Expedition go={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Today is the last day of this trip' })).toBeTruthy();
  });
});

describe('Friends', () => {
  it('on a phone puts requests first and folds the code, list and sharing into Manage friends', () => {
    asPhone(true);
    set({ social: { ...h.state.social, requests: [{ id: 'rq1', requester_id: 'f3', display_name: 'Priya Shah', school: null, avatar_url: null, created_at: new Date().toISOString() }] } });
    render(<Friends go={() => {}} />);
    const requests = screen.getByRole('heading', { name: 'Friend requests' });
    const manage = screen.getByRole('button', { name: /Manage friends/ });
    expect(requests.compareDocumentPosition(manage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(manage.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('heading', { name: 'Sharing' })).toBeNull();
    fireEvent.click(manage);
    expect(screen.getByRole('heading', { name: 'Sharing' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your friend code' })).toBeTruthy();
  });

  it('Copy puts the code on the clipboard, and says so if it cannot', async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<Friends go={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(h.state.snap.profile.friend_code);
    cleanup();
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    render(<Friends go={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText(/Couldn't copy here/)).toBeTruthy();
  });

  it('removing a friend asks first, in the page', async () => {
    render(<><ConfirmHost /><Friends go={() => {}} /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Leo Park' }));
    const dialog = within(await screen.findByRole('dialog', { hidden: true }));
    expect(dialog.getByRole('heading', { name: 'Remove Leo Park as a friend?', hidden: true })).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Remove friend', hidden: true }));
    await waitFor(() => expect(h.api.removeFriend).toHaveBeenCalledWith('fs-f2'));
  });
});

describe("A friend's profile", () => {
  it('uses the same bars as Home and says calmly what is private', async () => {
    h.api.friendProfile = vi.fn(async () => ({ id: 'f1', display_name: 'Maya Chen', school: null, avatar_url: null, registered_on: '2026-01-10', target_level: 'bm',
      shares: { goals: false, logs: false, hours: true, target: true }, hours: { vps: 54, pd: 21, pf: 30 }, goals: null, entries: null }));
    render(<FriendProfileScreen go={() => {}} friendId="f1" />);
    expect(await screen.findByRole('progressbar', { name: "Maya's Voluntary Public Service" })).toBeTruthy();
    expect(screen.getByText('46 to go')).toBeTruthy();
    expect(screen.getByText('Maya keeps their goals private.')).toBeTruthy();
    expect(screen.getByText('Maya keeps their log private.')).toBeTruthy();
  });
});
