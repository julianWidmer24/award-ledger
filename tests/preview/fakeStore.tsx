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
const api = new Proxy({} as Record<string, unknown>, {
  get: (_t, key: string) => {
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
  const value = {
    session: state === 'signed-out' ? null : { user: { id: snapshot.profile.id, email: 'participant@example.org' } },
    authReady: true, recovering: false, setRecovering: () => {},
    snapshot: state === 'loading' || state === 'first-error' ? null : snapshot,
    social, feed: [], mediaUrl: () => undefined, loading: false, error, reload, api,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useStore(): any { return useContext(Ctx); }
export function useSnapshot() { return snapshot; }
export function usePref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem('award-ledger:' + key) as T) || fallback);
  return [v, (n: T) => { setV(n); localStorage.setItem('award-ledger:' + key, n); }];
}
