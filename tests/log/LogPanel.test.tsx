// @vitest-environment jsdom
// The Log hours panel in a pretend browser (jsdom), with a pretend store: one entry per double
// click, nothing lost when saving fails or the panel closes, focus back where it was, and Undo.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import type { Snapshot } from '../../src/derive';
import { completeSnapshot } from '../print/fixtures';

// ─── A pretend store: the snapshot can change, and components re-render when it does ───
const h = vi.hoisted(() => ({
  snap: null as unknown as Snapshot,
  listeners: new Set<() => void>(),
  api: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const setSnap = (s: Snapshot) => { h.snap = s; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', () => ({
  useSnapshot: () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.snap),
  useStore: () => ({ api: h.api, session: { user: { id: 'u1' } }, social: { friends: [], requests: [], checkins: [] } }),
  usePref: (_k: string, fallback: string) => [fallback, () => {}],
}));
vi.mock('../../src/lib/supabase', () => ({
  isConfigured: true, supabase: {},
  errorMessage: (e: unknown) => (e as Error)?.message ?? String(e),
}));

import { LogPanel, restoreLogDraft, type SavedEntry } from '../../src/log/LogPanel';
import { Dashboard } from '../../src/screens/Dashboard';

// jsdom has no layout, no matchMedia and no scrolling: just enough of each to run.
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  Element.prototype.scrollIntoView = () => {};
  HTMLElement.prototype.getClientRects = function (this: HTMLElement) { return (this.isConnected ? [{}] : []) as never; };
  setSnap(completeSnapshot());
  h.api.addEntry = vi.fn(async () => 'new1');
  h.api.deleteEntry = vi.fn(async () => {});
  h.api.addActivity = vi.fn();
  restoreLogDraft('nobody', null as never);   // forget the last test's draft
});
afterEach(cleanup);

/** A page with an "Open" button for the panel, like the frame's Log hours button. */
function Page({ onSaved = () => {} }: { onSaved?: (e: SavedEntry) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && <LogPanel onClose={() => setOpen(false)} onSaved={e => { onSaved(e); setOpen(false); }} />}
    </>
  );
}
const open = () => {
  const b = screen.getByRole('button', { name: 'Open' });
  b.focus();
  fireEvent.click(b);
  return b;
};
const dialog = () => screen.getByRole('dialog', { hidden: true });
const inDialog = () => within(dialog());

describe('Log hours panel', () => {
  it('opens on the last entry’s area with its most recent activity, and names the amount on Save', () => {
    render(<Page />);
    open();
    expect(inDialog().getByRole('button', { name: 'Personal development', pressed: true })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: /Classical guitar/, pressed: true })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: 'Save 1 h' })).toBeTruthy();
  });

  it('opens on the area in the address (#/log/vps)', () => {
    render(<LogPanel area="vps" onClose={() => {}} onSaved={() => {}} />);
    expect(inDialog().getByRole('button', { name: 'Public service', pressed: true })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: /Food bank/, pressed: true })).toBeTruthy();
  });

  it('a double click makes one entry, and success waits for the save', async () => {
    let finish!: (id: string) => void;
    h.api.addEntry = vi.fn(() => new Promise<string>(r => { finish = r; }));
    const onSaved = vi.fn();
    render(<Page onSaved={onSaved} />);
    open();
    const save = inDialog().getByRole('button', { name: 'Save 1 h' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(h.api.addEntry).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(inDialog().getByRole('button', { name: 'Saving…' })).toHaveProperty('disabled', true));
    expect(onSaved).not.toHaveBeenCalled();
    await act(async () => finish('new1'));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved.mock.calls[0][0]).toMatchObject({ id: 'new1', mins: 60, activityName: 'Classical guitar', area: 'pd' });
    expect(h.api.addEntry).toHaveBeenCalledWith({ activity_id: 'a3', date: expect.any(String), hours: 1, description: undefined });
  });

  it('saves 2 h 37 min as 2.62 h with the minus and plus buttons', async () => {
    render(<Page />);
    open();
    fireEvent.click(inDialog().getByRole('button', { name: 'Other' }));
    fireEvent.change(inDialog().getByLabelText('Minutes'), { target: { value: '37' } });
    fireEvent.click(inDialog().getByRole('button', { name: 'One hour more' }));
    expect(inDialog().getByRole('button', { name: 'Save 2 h 37 min' })).toBeTruthy();
    fireEvent.click(inDialog().getByRole('button', { name: 'Save 2 h 37 min' }));
    await waitFor(() => expect(h.api.addEntry).toHaveBeenCalledWith(expect.objectContaining({ hours: 2.62 })));
  });

  it('a failed save keeps the panel open, with everything typed and the reason', async () => {
    h.api.addEntry = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const onSaved = vi.fn();
    render(<Page onSaved={onSaved} />);
    open();
    fireEvent.change(inDialog().getByLabelText(/What did you do/), { target: { value: 'Scales and an étude' } });
    fireEvent.click(inDialog().getByRole('button', { name: '1 h 30' }));
    fireEvent.click(inDialog().getByRole('button', { name: 'Save 1 h 30 min' }));
    const alert = await inDialog().findByRole('alert');
    expect(alert.textContent).toMatch(/Couldn’t reach the server, so nothing was saved/);
    expect(onSaved).not.toHaveBeenCalled();
    expect((inDialog().getByLabelText(/What did you do/) as HTMLTextAreaElement).value).toBe('Scales and an étude');
    expect(inDialog().getByRole('button', { name: 'Save 1 h 30 min' })).toHaveProperty('disabled', false);
  });

  it('closing keeps what was typed for next time', () => {
    render(<Page />);
    open();
    fireEvent.click(inDialog().getByRole('button', { name: 'Physical fitness' }));
    fireEvent.change(inDialog().getByLabelText(/What did you do/), { target: { value: 'Hill repeats' } });
    fireEvent.click(inDialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    open();
    expect(inDialog().getByRole('button', { name: 'Physical fitness', pressed: true })).toBeTruthy();
    expect((inDialog().getByLabelText(/What did you do/) as HTMLTextAreaElement).value).toBe('Hill repeats');
  });

  it('a link to another area keeps the time and note, and switches the area', () => {
    const { unmount } = render(<Page />);
    open();
    fireEvent.click(inDialog().getByRole('button', { name: '4 h' }));
    fireEvent.change(inDialog().getByLabelText(/What did you do/), { target: { value: 'Recital' } });
    fireEvent.click(inDialog().getByRole('button', { name: 'Cancel' }));
    unmount();
    render(<LogPanel area="pf" onClose={() => {}} onSaved={() => {}} />);
    expect(inDialog().getByRole('button', { name: 'Physical fitness', pressed: true })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: /Cross-country/, pressed: true })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: 'Save 4 h' })).toBeTruthy();
    expect((inDialog().getByLabelText(/What did you do/) as HTMLTextAreaElement).value).toBe('Recital');
  });

  it('Escape closes it and puts focus back on the button that opened it', async () => {
    render(<Page />);
    const opener = open();
    expect(document.activeElement?.textContent).toBe('Log hours');   // the panel's title
    fireEvent(dialog(), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('a press on the dimmed page closes it; a press inside does not', () => {
    render(<Page />);
    open();
    fireEvent.pointerDown(inDialog().getByText('Area'));
    fireEvent.click(dialog());   // a drag that started inside and ended outside
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeNull();
    fireEvent.pointerDown(dialog());
    fireEvent.click(dialog());
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it('shows "At a private business" only for Public service, and paid work turns Save off', () => {
    render(<Page />);
    open();
    expect(inDialog().queryByLabelText('At a private business')).toBeNull();
    fireEvent.click(inDialog().getByRole('button', { name: 'Public service' }));
    fireEvent.click(inDialog().getByLabelText('At a private business'));
    expect(inDialog().getByRole('button', { name: 'Save 1 h' })).toHaveProperty('disabled', true);
    expect(inDialog().getByText(/fix the message under the checkboxes/)).toBeTruthy();
    fireEvent.click(inDialog().getByLabelText('At a private business'));
    fireEvent.click(inDialog().getByLabelText('This was paid work'));
    expect(inDialog().getByRole('button', { name: 'Save 1 h' })).toHaveProperty('disabled', true);
  });

  it('with no activities at all, opens straight to "Add your first activity"', () => {
    setSnap({ ...completeSnapshot(), activities: [], entries: [] });
    render(<Page />);
    open();
    expect(inDialog().getByRole('heading', { name: 'Add your first activity' })).toBeTruthy();
    expect(inDialog().getByLabelText(/Activity name/)).toBeTruthy();
  });
});

describe('after saving, on Home', () => {
  it('says what was saved, and Undo removes the entry so the jar goes back down', async () => {
    const before = completeSnapshot();
    h.api.addEntry = vi.fn(async (e: { activity_id: string; date: string; hours: number }) => {
      setSnap({ ...h.snap, entries: [{ id: 'new1', user_id: 'u1', status: 'logged', approval_item_id: null, description: null, created_at: new Date().toISOString(), ...e }, ...h.snap.entries] });
      return 'new1';
    });
    h.api.deleteEntry = vi.fn(async (id: string) => { setSnap({ ...h.snap, entries: h.snap.entries.filter(e => e.id !== id) }); });
    function Home() {
      const [log, setLog] = useState<{ area?: 'vps' } | null>({ area: 'vps' });
      return <Dashboard go={() => {}} log={log} onCloseLog={() => setLog(null)} />;
    }
    render(<Home />);
    const jar = () => screen.getByRole('progressbar', { name: 'Public service' }).getAttribute('aria-valuetext');
    expect(jar()).toBe('62 of 60 hours');
    fireEvent.click(inDialog().getByRole('button', { name: '2 h' }));
    fireEvent.click(inDialog().getByRole('button', { name: 'Save 2 h' }));
    await screen.findByText(/Saved 2 h to Food bank\./);
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    expect(jar()).toBe('64 of 60 hours');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await screen.findByText(/Removed 2 h from Food bank\./);
    expect(h.api.deleteEntry).toHaveBeenCalledWith('new1');
    expect(jar()).toBe('62 of 60 hours');
    expect(h.snap.entries.length).toBe(before.entries.length);
  });
});
