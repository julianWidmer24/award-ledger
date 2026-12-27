// Stands in for src/store.tsx in the preview, with the complete made-up participant from
// tests/print/fixtures.ts. ?state= picks what the frame shows:
//   ok (default) · refresh-error · first-error · loading · signed-out
// ?sidebar=hidden starts with the sidebar hidden.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { completeSnapshot } from '../print/fixtures';

const state = new URLSearchParams(location.search).get('state') ?? 'ok';
// ?sidebar=hidden starts with the web sidebar hidden (the frame keeps that in localStorage).
localStorage.setItem('award-ledger:sidebar', new URLSearchParams(location.search).get('sidebar') ?? 'shown');
const now = new Date().toISOString();

const snapshot = completeSnapshot();
// ?level=bc|sc|gc|bm|sm|gm sets the target level; ?birthday=none and ?entries=none show those states.
const q = new URLSearchParams(location.search);
if (q.get('level')) snapshot.profile.target_level = q.get('level')!;
if (q.get('birthday') === 'none') snapshot.profile.birthday = null;
if (q.get('entries') === 'none') snapshot.entries = [];
// ?entries=logged makes the three newest entries still editable (Edit opens the entry editor).
if (q.get('entries') === 'logged') snapshot.entries = snapshot.entries.map((e, i) => (i < 3 ? { ...e, status: 'logged', approval_item_id: null } : e));
snapshot.expeditionInvites = [{ expedition: { ...snapshot.expeditions[0], id: 'inv1', name: 'Sierra loop', user_id: 'f1' }, invitedByName: 'Maya Chen' }];

const social = {
  friends: [
    { friendship_id: 'fs1', id: 'f1', display_name: 'Maya Chen', school: 'Lincoln High School', avatar_url: null, target_level: 'bm', registered_on: '2026-01-10', hours_vps: 54, hours_pd: 21, hours_pf: 30, week_hours: 3, last_logged: now.slice(0, 10), activity_names: null },
    { friendship_id: 'fs2', id: 'f2', display_name: 'Leo Park', school: null, avatar_url: null, target_level: null, registered_on: '2026-02-01', hours_vps: null, hours_pd: null, hours_pf: null, week_hours: null, last_logged: null, activity_names: null },
  ],
  requests: [{ id: 'rq1', requester_id: 'f3', display_name: 'Priya Shah', school: 'Lincoln High School', avatar_url: null, created_at: now }],
  checkins: [],
};

const ok = () => Promise.resolve();
// Saving and undoing really change the made-up entries, so the jars move. ?fail=save makes Save fail
// as if offline; ?activities=none starts with no activities (Log hours opens on "Add your first activity").
if (q.get('activities') === 'none') { snapshot.activities = []; snapshot.entries = []; }
let changed = () => {};
const wait = () => new Promise(r => setTimeout(r, 400));
const api = new Proxy({} as Record<string, unknown>, {
  get: (_t, key: string) => {
    if (key === 'addEntry') return async (e: { activity_id: string; date: string; hours: number; description?: string }) => {
      await wait();
      if (q.get('fail') === 'save') throw new TypeError('Failed to fetch');
      const id = 'new-' + Math.random().toString(36).slice(2, 8);
      snapshot.entries = [{ id, user_id: snapshot.profile.id, activity_id: e.activity_id, date: e.date, hours: e.hours, description: e.description ?? null, status: 'logged', approval_item_id: null, created_at: new Date().toISOString() }, ...snapshot.entries];
      changed();
      return id;
    };
    if (key === 'deleteEntry') return async (id: string) => { await wait(); snapshot.entries = snapshot.entries.filter(e => e.id !== id); changed(); };
    if (key === 'addActivity') return async (a: Record<string, unknown>) => {
      await wait();
      const made = { id: 'act-' + Math.random().toString(36).slice(2, 8), user_id: snapshot.profile.id, archived: false, created_at: new Date().toISOString(), ...a };
      snapshot.activities = [...snapshot.activities, made as never];
      changed();
      return made;
    };
    if (key === 'friendProfile') return () => Promise.resolve({ id: 'f1', display_name: 'Maya Chen', school: 'Lincoln High School', avatar_url: null, registered_on: '2026-01-10', target_level: 'bm', shares: { goals: false, logs: false, hours: true, target: true }, hours: { vps: 54, pd: 21, pf: 30 }, goals: null, entries: null });
    if (key === 'expeditionMembers') return () => Promise.resolve([]);
    if (key === 'mediaUrls') return () => Promise.resolve({});
    if (key === 'sendEntries' || key === 'sendGoal' || key === 'resendApproval') return () => Promise.resolve({ sent: [], failed: [] });
    return ok;
  },
});

const Ctx = createContext<Record<string, unknown> | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [error, setError] = useState<string | null>(state === 'refresh-error' || state === 'first-error' ? 'Failed to fetch' : null);
  const reload = useCallback(async () => { setError(null); }, []);
  const [version, setVersion] = useState(0);
  changed = () => setVersion(v => v + 1);
  const value = {
    version, current: { ...snapshot },
    session: state === 'signed-out' ? null : { user: { id: snapshot.profile.id, email: 'participant@example.org' } },
    authReady: true, recovering: false, setRecovering: () => {},
    snapshot: state === 'loading' || state === 'first-error' ? null : snapshot,
    social, feed: [], mediaUrl: () => undefined, loading: false, error, reload, api,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useStore(): any { return useContext(Ctx); }
export function useSnapshot() { return (useContext(Ctx)?.current as typeof snapshot | undefined) ?? snapshot; }
export function usePref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem('award-ledger:' + key) as T) || fallback);
  return [v, (n: T) => { setV(n); localStorage.setItem('award-ledger:' + key, n); }];
}
