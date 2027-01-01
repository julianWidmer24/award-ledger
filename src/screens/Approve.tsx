// The page a validator or advisor reaches from an approval email. No account needed.
// Opening it only reads the request (approval_view); nothing changes until the approver presses
// the submit button, which sends one POST (approval_respond). Email scanners that open links
// therefore cannot approve anything.
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { GOAL_AREAS, areaByKey } from '../data';
import { fmtDate, parseISODate } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { CheckIcon, Field, Logo, Notice, useAsync } from '../components/ui';
import { fmtStoredHours } from '../homeModel';
import type { ApprovalItem } from '../types';

type State = 'ok' | 'used' | 'cancelled' | 'expired' | 'replaced' | 'invalid';
interface View {
  state: State;
  kind?: 'entries' | 'goal';
  approver_role?: 'validator' | 'advisor';
  approver_name?: string | null;
  participant?: string;
  expires_at?: string;
  responded_at?: string;
  items?: { id: string; snapshot: ApprovalItem['snapshot'] }[];
}
type Decision = { decision: 'approved' | 'returned' | null; note: string };

const MESSAGES: Record<Exclude<State, 'ok'>, [string, string]> = {
  used: ['Already answered', 'This request has already been answered. Thank you, there is nothing more to do.'],
  cancelled: ['Request cancelled', 'The participant cancelled this request, so there is nothing to do. If they need you, they will send a new email.'],
  expired: ['This link has expired', 'Approval links last 30 days. Ask the participant to send the request again from Award Ledger.'],
  replaced: ['A newer email was sent', 'The participant sent this request again, which replaced this link. Please use the link in the most recent email.'],
  invalid: ['This link is not valid', 'Check that you opened the whole link from the email. If it still does not work, ask the participant to send the request again.'],
};

export function ApprovePage({ token }: { token: string }) {
  const [view, setView] = useState<View | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [name, setName] = useState('');
  const [done, setDone] = useState<{ approved: number; returned: number } | null>(null);
  const { busy, error, run, setError } = useAsync();

  const load = useCallback(async () => {
    setLoadError(null);
    const { data, error } = await supabase.rpc('approval_view', { p_token: token });
    if (error) { setLoadError('Could not load this request. Please try again in a moment.'); return; }
    const v = data as View;
    setView(v);
    if (v.state === 'ok') {
      setDecisions(d => Object.fromEntries((v.items ?? []).map(i => [i.id, d[i.id] ?? { decision: null, note: '' }])));
      setName(n => n || v.approver_name || '');
    }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const set = (id: string, patch: Partial<Decision>) => setDecisions(d => ({ ...d, [id]: { ...d[id], ...patch } }));
  const items = view?.items ?? [];
  const undecided = items.filter(i => !decisions[i.id]?.decision).length;
  const isGoal = view?.kind === 'goal';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (undecided) { setError(`Choose approve or return for ${undecided === 1 ? 'the remaining item' : `all ${undecided} remaining items`}.`); return; }
    if (name.trim().length < 2) { setError('Type your full name to confirm.'); return; }
    void run(async () => {
      const { data, error } = await supabase.rpc('approval_respond', {
        p_token: token, p_name: name.trim(),
        p_decisions: items.map(i => ({ item_id: i.id, decision: decisions[i.id].decision, note: decisions[i.id].note.trim() })),
      });
      if (error) { await load(); throw new Error(error.message); }
      setDone(data as { approved: number; returned: number });
    });
  };

  // Calm on purpose (SPEC §8): no menu, no moving fireflies, no sound, large text. Most people here
  // are adults opening the app for the first time from an email.
  const shell = (body: ReactNode) => (
    <main className="approve">
      <header className="approve-top"><Logo size={28} /></header>
      <section aria-label="Approval request" className="approve-body">{body}</section>
    </main>
  );

  if (loadError) return shell(<Notice kind="block">{loadError} <button className="link-btn" onClick={() => void load()}>Try again</button></Notice>);
  if (!view) return shell(<p className="text-muted">Loading the request…</p>);

  if (done) {
    return shell(
      <div className="card approve-card">
        <h1>Thank you, {name.trim()}</h1>
        <p>
          {isGoal
            ? done.approved ? `You signed ${view.participant}'s goal.` : `You returned ${view.participant}'s goal with your note.`
            : `You approved ${done.approved} and returned ${done.returned} ${done.approved + done.returned === 1 ? 'session' : 'sessions'}.`}
          {' '}{view.participant} will see your answer in Award Ledger. You can close this page.
        </p>
      </div>,
    );
  }

  if (view.state !== 'ok') {
    const [title, text] = MESSAGES[view.state];
    return shell(
      <div className="card approve-card">
        <h1>{title}</h1>
        <p>{text}{view.state === 'used' && view.responded_at ? ` (answered ${fmtDate(new Date(view.responded_at))})` : ''}</p>
      </div>,
    );
  }

  const total = items.reduce((n, i) => n + Number(i.snapshot.hours ?? 0), 0);
  const goalArea = isGoal ? GOAL_AREAS.find(g => g.key === items[0]?.snapshot.area)?.name ?? 'program' : '';
  return shell(
    <form onSubmit={submit} className="approve-form">
      <div className="approve-intro">
        <p className="approve-context">Congressional Award · {isGoal ? 'Advisor signature' : 'Validator approval'}</p>
        <h1>
          {isGoal ? `${view.participant} asked you to sign their ${goalArea} goal`
            : `${view.participant} asked you to confirm ${items.length} ${items.length === 1 ? 'session' : 'sessions'}`}
        </h1>
        <p>
          {isGoal
            ? `${view.participant} named you as their advisor. Read version ${items[0]?.snapshot.version ?? 1} of the goal below, then sign it or return it with a note.`
            : `${view.participant} named you as the validator for these activities (${Math.round(total * 100) / 100} ${total === 1 ? 'hour' : 'hours'} in all). Approve each session you supervised, or return it with a note saying what needs fixing.`}
        </p>
        <p className="approve-note">Opening this page doesn't approve anything. Your answer is sent only when you press the button at the bottom.
        </p>
      </div>

      {items.length > 1 && !isGoal && (
        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={() => items.forEach(i => set(i.id, { decision: 'approved' }))}>Approve all</button>
        </div>
      )}

      {items.map(i => {
        const d = decisions[i.id] ?? { decision: null, note: '' };
        const date = parseISODate(i.snapshot.date ?? null);
        return (
          <div key={i.id} className={`card approve-item${d.decision ? ' decided' : ''}`}>
            {isGoal ? (
              <>
                <p className="approve-meta">{goalArea} goal · version {i.snapshot.version}</p>
                <h2>{i.snapshot.title}</h2>
                <p style={{ whiteSpace: 'pre-wrap' }}>{i.snapshot.text}</p>
              </>
            ) : (
              <>
                <div className="approve-item-head">
                  <span className="approve-meta">{date ? fmtDate(date) : i.snapshot.date}{i.snapshot.area ? ` · ${areaByKey(i.snapshot.area).label}` : ''}</span>
                  <strong className="num approve-hours">{fmtStoredHours(Number(i.snapshot.hours ?? 0))} h</strong>
                </div>
                <h2>{i.snapshot.activity}</h2>
                <p>{i.snapshot.description || <span className="muted">No description</span>}</p>
              </>
            )}
            <div className="decide" role="radiogroup" aria-label="Your decision">
              {(['approved', 'returned'] as const).map(choice => (
                <button key={choice} type="button" role="radio" aria-checked={d.decision === choice} className={`decide-btn ${choice}`} onClick={() => set(i.id, { decision: choice })}>
                  {d.decision === choice && <CheckIcon size={18} />}
                  {choice === 'approved' ? (isGoal ? 'Sign' : 'Approve') : 'Return'}
                </button>
              ))}
            </div>
            <Field label={d.decision === 'returned' ? 'What needs fixing? (optional)' : 'Note (optional)'}>
              <input className="input" maxLength={1000} value={d.note} onChange={e => set(i.id, { note: e.target.value })} placeholder={d.decision === 'returned' ? 'e.g. That shift was 2 hours, not 3' : ''} />
            </Field>
          </div>
        );
      })}

      <div className="card approve-item">
        <Field label="Your full name" hint={isGoal
          ? `By submitting, you confirm you are ${view.participant}'s advisor and have reviewed this goal.`
          : `By submitting, you confirm you supervised the sessions you approve and that their details are accurate to the best of your knowledge.`}>
          <input className="input" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={120} />
        </Field>
        {error && <Notice kind="block">{error}</Notice>}
        <div className="approve-submit">
          {items.length > 1 && <span className="muted">{items.length - undecided} of {items.length} decided</span>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Sending…' : undecided ? `Decide ${undecided} more` : 'Submit my answer'}
          </button>
        </div>
        {view.expires_at && <p className="muted" style={{ margin: 0 }}>This link works once and expires {fmtDate(new Date(view.expires_at))}.</p>}
      </div>
    </form>,
  );
}
