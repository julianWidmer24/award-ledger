// @vitest-environment jsdom
// Phase 4's "done" check, on Home in a pretend browser with a pretend store: log, fix a returned
// entry and send it again, send the rest, resend and cancel, without leaving Home.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import type { Snapshot } from '../../src/derive';
import type { ApprovalRequest, Entry } from '../../src/types';
import { incompleteSnapshot } from '../print/fixtures';

const h = vi.hoisted(() => ({
  snap: null as unknown as Snapshot,
  listeners: new Set<() => void>(),
  api: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const setSnap = (s: Snapshot) => { h.snap = s; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', () => ({
  useSnapshot: () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.snap),
  useStore: () => ({ api: h.api, session: { user: { id: 'u1', email: 'me@example.org' } }, social: { friends: [], requests: [], checkins: [] } }),
  usePref: (_k: string, fallback: string) => [fallback, () => {}],
}));
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: {}, errorMessage: (e: unknown) => (e as Error)?.message ?? String(e) }));

import { Dashboard } from '../../src/screens/Dashboard';

const patchEntries = (f: (e: Entry) => Entry) => setSnap({ ...h.snap, entries: h.snap.entries.map(f) });
let n = 0;

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  Element.prototype.scrollIntoView = () => {};
  window.confirm = () => true;
  setSnap(incompleteSnapshot());
  h.api.addEntry = vi.fn(async (e: { activity_id: string; date: string; hours: number }) => {
    const id = 'new' + ++n;
    setSnap({ ...h.snap, entries: [{ id, user_id: 'u1', status: 'logged', approval_item_id: null, description: null, created_at: new Date().toISOString(), ...e }, ...h.snap.entries] });
    return id;
  });
  h.api.updateEntry = vi.fn(async (id: string, p: Partial<Entry>) => patchEntries(e => (e.id === id ? { ...e, ...p } : e)));
  h.api.sendEntries = vi.fn(async (ids: string[]) => {
    const r: ApprovalRequest = {
      id: 'req' + ++n, kind: 'entries', approver_role: 'validator', approver_email: 'priya@example.org', approver_name: 'Priya Natarajan',
      status: 'sent', created_at: new Date().toISOString(), sent_at: new Date().toISOString(), responded_at: null, responder_name: null,
      expires_at: new Date(Date.now() + 30 * 864e5).toISOString(),
      items: ids.map(id => ({ id: 'i' + id, entry_id: id, goal_id: null, snapshot: {}, decision: null, note: null, decided_at: null })),
    };
    setSnap({ ...h.snap, approvals: [r, ...h.snap.approvals], entries: h.snap.entries.map(e => (ids.includes(e.id) ? { ...e, status: 'sent' } : e)) });
    return { sent: [{ approver_email: 'priya@example.org', items: ids.length }], failed: [] };
  });
  h.api.resendApproval = vi.fn(async () => ({ sent: [{ approver_email: 'priya@example.org', items: 1 }], failed: [] }));
  h.api.cancelApproval = vi.fn(async (id: string) => setSnap({ ...h.snap, approvals: h.snap.approvals.map(r => (r.id === id ? { ...r, status: 'cancelled' } : r)) }));
  h.api.deleteEntry = vi.fn();
  h.api.updateProfile = vi.fn(async (p: object) => setSnap({ ...h.snap, profile: { ...h.snap.profile, ...p } }));
});
afterEach(cleanup);

function Home() {
  const [log, setLog] = useState<{ area?: 'vps' } | null>(null);
  return (
    <>
      <button onClick={() => setLog({ area: 'vps' })}>Log hours</button>
      <Dashboard go={() => {}} log={log} onCloseLog={() => setLog(null)} />
    </>
  );
}
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
/** Press a task's button, whether it is the next-step card or a row under After that (open the row first). */
const pressTask = (title: RegExp, label: string) => {
  if (!screen.queryByRole('button', { name: label })) fireEvent.click(screen.getByRole('button', { name: title }));
  fireEvent.click(screen.getByRole('button', { name: label }));
};
const status = (note: string | null) => h.snap.entries.find(e => e.description === note)?.status;

describe('Home: log, send, fix, resend and cancel without leaving it', () => {
  // Done lasts until the page reloads (module state), so this runs before anything is finished.
  it('a task that disappears for another reason is not moved to Done', async () => {
    render(<Home />);
    // Cancel the open request without pressing any task: nothing is celebrated.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    await waitFor(() => expect(h.api.cancelApproval).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 900));
    expect(screen.queryByRole('heading', { name: 'Done' })).toBeNull();
  });
  it('keeps what was emailed, and what was not, on screen when a partial send changes the next step', async () => {
    render(<Home />);
    fireEvent.click(screen.getByRole('button', { name: 'Log hours' }));
    const panel = within(screen.getByRole('dialog', { hidden: true }));
    fireEvent.click(panel.getByRole('button', { name: '2 h' }));
    fireEvent.click(panel.getByRole('button', { name: 'Save 2 h' }));
    await screen.findByText(/Saved 2 h to Animal shelter dog walking/);
    // Three to send makes it the next step. The returned one stays behind, so afterwards "Fix entry" is more urgent.
    const send = h.api.sendEntries.getMockImplementation()!;
    h.api.sendEntries.mockImplementation(async (ids: string[]) => ({ ...await send(ids), failed: [{ approver_email: 'sam@example.org', error: 'Refused.' }] }));
    const card = () => screen.getByRole('heading', { name: 'Next step' }).parentElement!;
    expect(within(card()).getByText('Send 3 entries for validation')).toBeTruthy();
    fireEvent.click(within(card()).getByRole('button', { name: 'Send shifts' }));
    fireEvent.click(screen.getByRole('button', { name: /Email validator \(2 entries\)/ }));
    await screen.findByText(/Emailed priya@example.org \(2 items\)/);
    expect(screen.getByText(/Not sent to sam@example.org/)).toBeTruthy();
    expect(screen.getByText(/returned by a validator/)).toBeTruthy();   // still listed, below
    // Done closes the panel, and the returned entry becomes the next step.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(within(card()).getByText(/returned by a validator/)).toBeTruthy();
  });
  it('walks the whole loop', async () => {
    render(<Home />);

    // Log 2 h of dog walking.
    fireEvent.click(screen.getByRole('button', { name: 'Log hours' }));
    const panel = within(screen.getByRole('dialog', { hidden: true }));
    fireEvent.click(panel.getByRole('button', { name: '2 h' }));
    fireEvent.change(panel.getByLabelText(/What did you do/), { target: { value: 'Bathed the dogs.' } });
    fireEvent.click(panel.getByRole('button', { name: 'Save 2 h' }));
    await screen.findByText(/Saved 2 h to Animal shelter dog walking/);

    // Fix entry opens the returned entry in Entries, with its editor and the validator's note.
    pressTask(/returned by a validator/, 'Fix entry');
    expect(screen.getByRole('tab', { name: 'Entries' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/This was a paid shift, please remove it/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('What you did'), { target: { value: 'Front desk, volunteer shift.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save entry' }));
    // Saving alone doesn't send it: Send again does.
    fireEvent.click(await screen.findByRole('button', { name: 'Send again' }));
    fireEvent.click(screen.getByRole('button', { name: /Email validator \(1 entry\)/ }));
    await screen.findByText(/Emailed priya@example.org \(1 item\)/);
    expect(status('Front desk, volunteer shift.')).toBe('sent');
    expect(h.api.sendEntries).toHaveBeenLastCalledWith([expect.any(String)], {});

    // Back on This week: the returned task was the one acted on and it is gone, so it moves to Done.
    tab('This week');
    const doneList = async (title: RegExp) => within((await screen.findByRole('heading', { name: 'Done' }, { timeout: 2000 })).parentElement!).findByText(title, {}, { timeout: 2000 });
    await doneList(/returned by a validator/);
    // Send the rest; that task moves to Done too.
    pressTask(/Send 2 entries for validation/, 'Send shifts');
    fireEvent.click(screen.getByRole('button', { name: /Email validator \(2 entries\)/ }));
    await screen.findByText(/Emailed priya@example.org \(2 items\)/);
    expect(status('Bathed the dogs.')).toBe('sent');
    await doneList(/Send 2 entries for validation/);

    // Waiting on someone: resend one request, cancel another. Cancelling unlocks its entries.
    const waiting = () => within(screen.getByRole('heading', { name: 'Waiting on someone' }).parentElement!);
    expect(waiting().getAllByRole('button', { name: 'Resend' })).toHaveLength(3);
    fireEvent.click(waiting().getAllByRole('button', { name: 'Resend' })[0]);
    await waitFor(() => expect(h.api.resendApproval).toHaveBeenCalledTimes(1));
    await screen.findByText(/Emailed priya@example.org \(1 item\)/);
    fireEvent.click(waiting().getAllByRole('button', { name: 'Cancel request' })[0]);
    await waitFor(() => expect(h.api.cancelApproval).toHaveBeenCalledTimes(1));
    expect(waiting().getAllByRole('button', { name: 'Resend' })).toHaveLength(2);
    // The cancelled entries are sendable again, so the send task is back.
    await act(async () => {});
    expect(screen.getAllByText(/Send \d entr(y|ies) for validation/).length).toBeGreaterThan(1);   // in the list and under Done
  });

});
