// @vitest-environment jsdom
// Requests to answer, on Home's This week: Accept and Decline each remove a friend request or a
// trip invitation (the store reloads after the change), and a failure keeps it with a message.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { levelById } from '../../src/data';
import { timeline, type Snapshot } from '../../src/derive';
import { completeSnapshot } from '../print/fixtures';

type Social = { friends: unknown[]; requests: { id: string; requester_id: string; display_name: string; school: string | null; avatar_url: string | null; created_at: string }[]; checkins: unknown[] };
const h = vi.hoisted(() => ({
  state: null as unknown as { snap: Snapshot; social: Social },
  listeners: new Set<() => void>(),
  api: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const set = (patch: Partial<typeof h.state>) => { h.state = { ...h.state, ...patch }; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', () => {
  const use = () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.state);
  return {
    useSnapshot: () => use().snap,
    useStore: () => ({ api: h.api, session: { user: { id: 'u1' } }, social: use().social }),
    usePref: (_k: string, fallback: string) => [fallback, () => {}],
  };
});
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: {}, errorMessage: (e: unknown) => (e as Error)?.message ?? String(e) }));

import { ThisWeek } from '../../src/home/ThisWeek';

const offline = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(() => {
  const snap = completeSnapshot();
  snap.expeditionInvites = [{ expedition: { ...snap.expeditions[0], id: 'inv1', name: 'Sierra loop', user_id: 'f1' }, invitedByName: 'Maya Chen' }];
  h.state = {
    snap,
    social: { friends: [], checkins: [], requests: [{ id: 'rq1', requester_id: 'f3', display_name: 'Priya Shah', school: null, avatar_url: null, created_at: new Date().toISOString() }] },
  };
  // Like the real store: change the data, then reload, so the request leaves the list.
  h.api.respondRequest = vi.fn(async (id: string) => set({ social: { ...h.state.social, requests: h.state.social.requests.filter(r => r.id !== id) } }));
  h.api.respondExpeditionInvite = vi.fn(async (id: string) => set({ snap: { ...h.state.snap, expeditionInvites: h.state.snap.expeditionInvites.filter(i => i.expedition.id !== id) } }));
});
afterEach(cleanup);

function Week() {
  const s = useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.state.snap);
  const target = levelById(s.profile.target_level);
  return <ThisWeek s={s} target={target} t={timeline(s.profile)} go={() => {}} onFixReturned={() => {}} />;
}
const requests = () => within(screen.getByRole('heading', { name: 'Requests to answer' }).parentElement!);
const rowOf = (text: RegExp) => screen.getByText(text).closest('li')!;

describe('Requests to answer', () => {
  it.each([[true, 'Accept'], [false, 'Decline']] as const)('%s: %s on a friend request removes it', async (accept, button) => {
    render(<Week />);
    fireEvent.click(within(rowOf(/wants to be friends/)).getByRole('button', { name: button }));
    await waitFor(() => expect(screen.queryByText(/wants to be friends/)).toBeNull());
    expect(h.api.respondRequest).toHaveBeenCalledWith('rq1', accept);
    expect(screen.getByText(/invited you to/)).toBeTruthy();   // the other request is still there
  });

  it.each([[true, 'Accept'], [false, 'Decline']] as const)('%s: %s on a trip invitation removes it', async (accept, button) => {
    render(<Week />);
    fireEvent.click(within(rowOf(/invited you to/)).getByRole('button', { name: button }));
    await waitFor(() => expect(screen.queryByText(/invited you to/)).toBeNull());
    expect(h.api.respondExpeditionInvite).toHaveBeenCalledWith('inv1', accept);
  });

  it('the section goes away once nothing is left to answer', async () => {
    render(<Week />);
    fireEvent.click(within(rowOf(/wants to be friends/)).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(screen.queryByText(/wants to be friends/)).toBeNull());
    fireEvent.click(within(rowOf(/invited you to/)).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Requests to answer' })).toBeNull());
  });

  it('a failed friend answer keeps the request and says what to do', async () => {
    h.api.respondRequest = vi.fn(offline);
    render(<Week />);
    fireEvent.click(within(rowOf(/wants to be friends/)).getByRole('button', { name: 'Accept' }));
    const alert = await requests().findByRole('alert');
    expect(alert.textContent).toBe('Couldn’t accept Priya Shah’s request. Check your connection and try again.');
    expect(screen.getByText(/wants to be friends/)).toBeTruthy();
    expect(within(rowOf(/wants to be friends/)).getByRole('button', { name: 'Accept' })).toHaveProperty('disabled', false);
  });

  it('a failed trip answer keeps the invitation and says what to do', async () => {
    h.api.respondExpeditionInvite = vi.fn(offline);
    render(<Week />);
    fireEvent.click(within(rowOf(/invited you to/)).getByRole('button', { name: 'Decline' }));
    const alert = await requests().findByRole('alert');
    expect(alert.textContent).toBe('Couldn’t decline the invitation to “Sierra loop”. Check your connection and try again.');
    expect(screen.getByText(/invited you to/)).toBeTruthy();
  });
});
