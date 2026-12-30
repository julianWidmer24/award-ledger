// Stands in for src/lib/supabase.ts in the preview: configured, with made-up sign-in and approval
// links. Nothing here reaches Supabase.
//   ?state=signed-out            sign in / sign up / forgot password
//     &fail=signin|signup|reset   make that step fail the way Supabase would
//   ?approval=entries|goal|used|expired|cancelled|replaced|invalid|offline   with #/approve/demo
//     (once answered, entries and goal show "Already answered" until the tab is closed)
export const isConfigured = true;

export function errorMessage(e: unknown): string {
  return typeof e === 'string' ? e : (e as { message?: string })?.message || 'Something went wrong.';
}

const q = new URLSearchParams(location.search);
const wait = () => new Promise(r => setTimeout(r, 400));
const failed = (code: string, message: string) => ({ data: { session: null, user: null }, error: { code, message, status: 400 } });

const days = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const iso = (n: number) => days(n).slice(0, 10);
const entryItems = [
  { id: 'i1', snapshot: { date: iso(-12), hours: 2, activity: 'Food bank — Saturday sorting shift', area: 'vps', description: 'Sorted and boxed donated produce.' } },
  { id: 'i2', snapshot: { date: iso(-5), hours: 1.5, activity: 'Food bank — Saturday sorting shift', area: 'vps', description: 'Trained two new volunteers on the date-check rules.' } },
  { id: 'i3', snapshot: { date: iso(-2), hours: 2.25, activity: 'Food bank — Saturday sorting shift', area: 'vps', description: null } },
];
const goalItem = { id: 'g1', snapshot: { area: 'vps', version: 2, title: 'Help run the Saturday food bank', text: 'Volunteer every Saturday morning through June.\n\nBy spring, train new volunteers on sorting and date checks.' } };

// Like the real link, an answered request stays answered: reloading shows "Already answered".
// Remembered for this tab only (sessionStorage), so a new tab starts with a fresh request.
const answeredKey = () => `preview-approval-answered:${q.get('approval') ?? 'entries'}`;

function approvalView() {
  const kind = q.get('approval') ?? 'entries';
  const answeredAt = sessionStorage.getItem(answeredKey());
  if (answeredAt && (kind === 'entries' || kind === 'goal')) return { state: 'used', responded_at: answeredAt };
  const base = { participant: 'Alex Kim', approver_name: 'Maria Chen', expires_at: days(24) };
  if (kind === 'entries') return { ...base, state: 'ok', kind: 'entries', approver_role: 'validator', items: entryItems };
  if (kind === 'goal') return { ...base, state: 'ok', kind: 'goal', approver_role: 'advisor', items: [goalItem] };
  return { state: kind, responded_at: kind === 'used' ? days(-1) : undefined };
}

export const supabase = {
  auth: {
    async signInWithPassword() {
      await wait();
      if (q.get('fail') === 'signin') return failed('invalid_credentials', 'Invalid login credentials');
      const u = new URL(location.href);
      u.searchParams.set('state', 'ok');
      location.replace(u.toString());   // signed in: show the app
      return { data: { session: {} }, error: null };
    },
    async signUp() {
      await wait();
      if (q.get('fail') === 'signup') return failed('user_already_exists', 'User already registered');
      return { data: { session: null, user: {} }, error: null };   // "Check your email"
    },
    async resetPasswordForEmail() { await wait(); return { data: {}, error: null }; },
    async updateUser() {
      await wait();
      if (q.get('fail') === 'reset') return failed('session_not_found', 'Auth session missing!');
      return { data: {}, error: null };
    },
    async signOut() { return { error: null }; },
  },
  async rpc(name: string, args: { p_decisions?: { decision: string }[] }) {
    await wait();
    if (q.get('approval') === 'offline') return { data: null, error: { message: 'Failed to fetch' } };
    if (name === 'approval_view') return { data: approvalView(), error: null };
    if (name === 'approval_respond') {
      const d = args.p_decisions ?? [];
      sessionStorage.setItem(answeredKey(), new Date().toISOString());
      return { data: { state: 'done', approved: d.filter(x => x.decision === 'approved').length, returned: d.filter(x => x.decision === 'returned').length }, error: null };
    }
    return { data: null, error: { message: `The preview has no ${name}.` } };
  },
} as never;
