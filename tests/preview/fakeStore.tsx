// Stands in for src/store.tsx in the preview, with the complete made-up participant from
// tests/print/fixtures.ts. ?state= picks what the frame shows:
//   ok (default) · refresh-error · first-error · loading · signed-out · recovering (after a reset link)
// ?who=new is a brand-new account: the welcome tour, then the first hours.
// ?trip=ended: a trip that has ended but is still planned (Mark completed).
// ?sidebar=hidden starts with the sidebar hidden.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

const state = new URLSearchParams(location.search).get('state') ?? 'ok';
// ?sidebar=hidden starts with the web sidebar hidden (the frame keeps that in localStorage).
localStorage.setItem('award-ledger:sidebar', new URLSearchParams(location.search).get('sidebar') ?? 'shown');
const now = new Date().toISOString();

// ?who=incomplete uses the participant who is still missing things (more tasks to show).
const who = new URLSearchParams(location.search).get('who');
const snapshot = who === 'incomplete' ? incompleteSnapshot() : completeSnapshot();
if (who === 'new') {
  Object.assign(snapshot, { activities: [], entries: [], goals: [], expeditions: [], memberships: [], expeditionInvites: [], resources: [], approvals: [] });
  snapshot.profile = { ...snapshot.profile, onboarded_at: null, birthday: null, registered_on: null, school: null, advisor_name: null, target_level: 'bc' };
}
// ?level=bc|sc|gc|bm|sm|gm sets the target level; ?birthday=none and ?entries=none show those states.
const q = new URLSearchParams(location.search);
if (q.get('level')) snapshot.profile.target_level = q.get('level')!;
if (q.get('birthday') === 'none') snapshot.profile.birthday = null;
if (q.get('entries') === 'none') snapshot.entries = [];
// ?trip=ended: the first trip ended yesterday but is still planned, so its page offers Mark completed.
if (q.get('trip') === 'ended' && snapshot.expeditions[0]) {
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  snapshot.expeditions = snapshot.expeditions.map((x, i) => (i === 0 ? { ...x, status: 'planned', start_date: day(-4), end_date: day(-1), itinerary: x.itinerary.length ? x.itinerary : [
    { day: 'Day 1', route: 'Tuolumne Meadows → Lyell Canyon', miles: '9', camp: 'Lyell Fork' },
    { day: 'Day 2', route: 'Lyell Canyon → Donohue Pass → Thousand Island Lake', miles: '11', camp: 'Thousand Island Lake' },
    { day: 'Day 3', route: 'Thousand Island Lake → Agnew Meadows', miles: '8', camp: '' },
  ] } : x));
}
// ?entries=logged makes the three newest entries still editable (Edit opens the entry editor).
if (q.get('entries') === 'logged') snapshot.entries = snapshot.entries.map((e, i) => (i < 3 ? { ...e, status: 'logged', approval_item_id: null } : e));
snapshot.expeditionInvites = [{ expedition: { ...snapshot.expeditions[0], id: 'inv1', name: 'Sierra loop', user_id: 'f1' }, invitedByName: 'Maya Chen' }];

// Changes when a friend request is answered, like the real store's reload.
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
let signOut = () => {};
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
    if (key === 'updateEntry') return async (id: string, p: Record<string, unknown>) => { await wait(); snapshot.entries = snapshot.entries.map(e => (e.id === id ? { ...e, ...p } : e)); changed(); };
    if (key === 'updateProfile') return async (p: Record<string, unknown>) => { await wait(); snapshot.profile = { ...snapshot.profile, ...p }; changed(); };
    if (key === 'updateActivity') return async (id: string, p: Record<string, unknown>) => { await wait(); snapshot.activities = snapshot.activities.map(a => (a.id === id ? { ...a, ...p } : a)); changed(); };
    if (key === 'sendEntries') return async (ids: string[]) => {
      await wait();
      const first = snapshot.activities.find(a => a.id === snapshot.entries.find(e => e.id === ids[0])?.activity_id);
      const email = first?.validator_email ?? 'validator@example.org';
      const now = new Date();
      snapshot.approvals = [{ id: 'req-' + Math.random().toString(36).slice(2, 8), kind: 'entries', approver_role: 'validator', approver_email: email, approver_name: first?.validator_name ?? null, status: 'sent', created_at: now.toISOString(), sent_at: now.toISOString(), responded_at: null, responder_name: null, expires_at: new Date(now.getTime() + 30 * 864e5).toISOString(), items: ids.map(id => ({ id: 'i' + id, entry_id: id, goal_id: null, snapshot: {}, decision: null, note: null, decided_at: null })) }, ...snapshot.approvals];
      snapshot.entries = snapshot.entries.map(e => (ids.includes(e.id) ? { ...e, status: 'sent' } : e));
      changed();
      return { sent: [{ approver_email: email, items: ids.length }], failed: [] };
    };
    if (key === 'cancelApproval') return async (id: string) => { await wait(); snapshot.approvals = snapshot.approvals.map(r => (r.id === id ? { ...r, status: 'cancelled' } : r)); changed(); };
    // Answering a request removes it, as the real store's reload does. ?fail=answer makes it fail as if offline.
    if (key === 'respondRequest') return async (id: string, accept: boolean) => {
      await wait();
      if (q.get('fail') === 'answer') throw new TypeError('Failed to fetch');
      const rq = social.requests.find(r => r.id === id);
      social.requests = social.requests.filter(r => r.id !== id);
      if (accept && rq) social.friends = [...social.friends, { friendship_id: id, id: rq.requester_id, display_name: rq.display_name, school: rq.school, avatar_url: rq.avatar_url, target_level: null, registered_on: null, hours_vps: null, hours_pd: null, hours_pf: null, week_hours: null, last_logged: null, activity_names: null }];
      changed();
    };
    if (key === 'respondExpeditionInvite') return async (expeditionId: string, accept: boolean) => {
      await wait();
      if (q.get('fail') === 'answer') throw new TypeError('Failed to fetch');
      const inv = snapshot.expeditionInvites.find(i => i.expedition.id === expeditionId);
      snapshot.expeditionInvites = snapshot.expeditionInvites.filter(i => i.expedition.id !== expeditionId);
      if (accept && inv) snapshot.expeditions = [...snapshot.expeditions, inv.expedition];
      changed();
    };
    if (key === 'signOut') return async () => signOut();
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
    if (key === 'saveExpedition') return async (x: Record<string, unknown>) => { await wait(); snapshot.expeditions = snapshot.expeditions.map(e => (e.id === x.id ? { ...e, ...x } : e)); changed(); };
    // Resources: saved links and uploads stay in memory for this tab; "opening" one shows a placeholder.
    if (key === 'addLink') return async (r: { title: string; url: string; category: string; notes?: string }) => { await wait(); snapshot.resources = [{ id: 'r-' + Math.random().toString(36).slice(2, 8), user_id: 'me', kind: 'link', title: r.title, url: r.url, storage_path: null, mime_type: null, size_bytes: null, category: r.category, notes: r.notes ?? null, created_at: new Date().toISOString() } as never, ...snapshot.resources]; changed(); };
    if (key === 'uploadDocument') return async (f: File, r: { title: string; category: string; notes?: string }) => { await wait(); snapshot.resources = [{ id: 'r-' + Math.random().toString(36).slice(2, 8), user_id: 'me', kind: 'file', title: r.title, url: null, storage_path: 'preview/' + f.name, mime_type: f.type || 'application/octet-stream', size_bytes: f.size, category: r.category, notes: r.notes ?? null, created_at: new Date().toISOString() } as never, ...snapshot.resources]; changed(); };
    if (key === 'deleteResource') return async (r: { id: string }) => { await wait(); snapshot.resources = snapshot.resources.filter(x => x.id !== r.id); changed(); };
    if (key === 'documentUrl') return () => Promise.resolve('about:blank');
    if (key === 'removeFriend') return async (id: string) => { await wait(); social.friends = social.friends.filter(f => f.friendship_id !== id); changed(); };
    if (key === 'mediaUrls') return () => Promise.resolve({});
    if (key === 'sendGoal' || key === 'resendApproval') return () => Promise.resolve({ sent: [{ approver_email: 'validator@example.org', items: 1 }], failed: [] });
    return ok;
  },
});

const Ctx = createContext<Record<string, unknown> | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [error, setError] = useState<string | null>(state === 'refresh-error' || state === 'first-error' ? 'Failed to fetch' : null);
  const reload = useCallback(async () => { setError(null); }, []);
  const [version, setVersion] = useState(0);
  changed = () => setVersion(v => v + 1);
  const [recovering, setRecovering] = useState(state === 'recovering');
  const [signedOut, setSignedOut] = useState(state === 'signed-out');
  signOut = () => setSignedOut(true);
  const value = {
    version, current: { ...snapshot },
    session: signedOut ? null : { user: { id: snapshot.profile.id, email: 'participant@example.org' } },
    authReady: true, recovering, setRecovering,
    snapshot: state === 'loading' || state === 'first-error' ? null : snapshot,
    social: { ...social }, feed: [], mediaUrl: () => undefined, loading: false, error, reload, api,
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
