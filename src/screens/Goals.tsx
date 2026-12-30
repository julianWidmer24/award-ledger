import { useEffect, useState } from 'react';
import type { ScreenProps } from '../App';
import { GOAL_AREAS, type GoalArea } from '../data';
import { decisionFor, isSelfReported, openRequestFor } from '../derive';
import { goalStatusLabel } from '../homeModel';
import { fmtDate, fmtISO } from '../lib/dates';
import { isEmail } from '../lib/email';
import { useLeaveGuard, whenLeaveOk } from '../lib/leaveGuard';
import { askConfirm } from '../components/ConfirmDialog';
import { useViewport } from '../frame/Frame';
import { useSnapshot, useStore } from '../store';
import type { SendResult } from '../types';
import { Field, Notice, useAsync } from '../components/ui';

const stamp = (iso: string | null | undefined) => (iso ? fmtDate(new Date(iso)) : '—');

export function Goals({ area: fromAddress }: ScreenProps & { /** From #/goals/<area>. */ area?: GoalArea }) {
  const s = useSnapshot();
  const { api, session } = useStore();
  const [area, setArea] = useState<GoalArea>(fromAddress ?? 'vps');
  // On a phone the list comes first and one goal opens at a time (SPEC §8). A link to #/goals/<area>
  // opens that goal straight away.
  const phone = useViewport() === 'phone';
  const [opened, setOpened] = useState(!!fromAddress);
  useEffect(() => { if (fromAddress) { setArea(fromAddress); setOpened(true); } }, [fromAddress]);
  const goal = s.goals.find(g => g.area === area);
  const meta = GOAL_AREAS.find(g => g.key === area)!;
  const [title, setTitle] = useState(goal?.title ?? '');
  const [text, setText] = useState(goal?.text ?? '');
  const [note, setNote] = useState('');
  const { busy, error, run, setError } = useAsync();
  const [advisorEmail, setAdvisorEmail] = useState(s.profile.advisor_email ?? '');
  const [sendResult, setSendResult] = useState<SendResult | null>(null);

  // Reset the editor when the selected area (or its saved goal) changes.
  useEffect(() => { setTitle(goal?.title ?? ''); setText(goal?.text ?? ''); setNote(''); setSendResult(null); }, [area, goal?.id, goal?.version, goal?.title, goal?.text]);

  const open = goal ? openRequestFor(s, { goalId: goal.id }) : null;
  const decision = goal ? decisionFor(s, goal.approval_item_id) : null;
  const selfSigned = !!goal && isSelfReported(goal);
  const dirty = title.trim() !== (goal?.title ?? '') || text.trim() !== (goal?.text ?? '');
  // Changing the title or the text of a signed goal starts a new, unsigned version.
  const revising = !!goal && goal.status === 'signed' && dirty;
  const [statusLabel, tagClass] = !goal ? ['Not written', 'tag-neutral'] : selfSigned ? ['Signed · self-reported', 'tag-neutral'] : goalStatusLabel(goal.status);
  const canSend = !!goal && !dirty && !open && goal.status !== 'signed' && !!goal.text.trim() && !!goal.title.trim();
  const needEmail = !s.profile.advisor_email;
  // Unsaved title/text (and any revision note with it) is lost on leaving: ask first.
  useLeaveGuard(dirty, `Discard your unsaved changes to the ${meta.name} goal?`);
  const pickArea = (a: GoalArea) => {
    if (a === area) { setOpened(true); return; }
    whenLeaveOk(() => { setArea(a); setOpened(true); });
  };
  const backToList = () => whenLeaveOk(() => setOpened(false));
  const showList = !phone || !opened;
  const showEditor = !phone || opened;
  const cancelRequest = (id: string) => void askConfirm({
    title: 'Cancel this request?', body: 'The link in the email stops working, and you can edit the goal again.',
    confirm: 'Cancel request', cancel: 'Keep it', danger: true,
  }).then(ok => { if (ok) void run(() => api.cancelApproval(id)); });

  const send = () => {
    if (!goal) return;
    const email = advisorEmail.trim().toLowerCase();
    if (needEmail && !isEmail(email)) { setError("Enter your advisor's email address."); return; }
    if (needEmail && email === session?.user.email?.toLowerCase()) { setError('That is your own email. Your advisor has to be someone else.'); return; }
    void run(async () => setSendResult(await api.sendGoal(goal.id, needEmail ? email : undefined)));
  };

  return (
    <section className="screen" aria-label="Goal setting">
      {showList && (
        <div>
          <h1 style={{ margin: 0 }}>Goals</h1>
          <p className="text-muted lede">One written goal for each program area, dated before the hours start. Each version keeps its history, and your advisor signs each one.</p>
        </div>
      )}

      <div className="goals-layout">
        {showList && <div className="goal-list">
          {GOAL_AREAS.map(g => {
            const gl = s.goals.find(x => x.area === g.key);
            const [st, cls] = !gl ? ['Not written', 'tag-neutral'] : isSelfReported(gl) ? ['Signed · self-reported', 'tag-neutral'] : goalStatusLabel(gl.status);
            return (
              <button key={g.key} className={`card goal-item${g.key === area ? ' on' : ''}`} aria-pressed={g.key === area} onClick={() => pickArea(g.key)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><span className="card-kicker">{g.name}</span><span className={`tag ${cls}`}>{st}</span></div>
                <div className="clamp-2" style={{ fontSize: 14, lineHeight: 1.4 }}>{gl?.text || <span className="muted">{g.hint}</span>}</div>
                {gl && <div className="card-meta">v{gl.version} · {fmtISO(gl.dated)}</div>}
              </button>
            );
          })}
        </div>}

        {showEditor && <div className="goal-open">
        {phone && <button type="button" className="link-btn goal-back" onClick={backToList}>← All goals</button>}
        <form className="card goal-form" onSubmit={e => { e.preventDefault(); void run(() => api.saveGoal(area, { title: title.trim(), text: text.trim() }, note.trim() || undefined)); }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
            <div><div className="card-kicker">{meta.name}</div><h3 style={{ margin: '4px 0 0' }}>{goal?.title || 'New goal'}</h3></div>
            <span className={`tag ${tagClass}`} style={{ fontSize: 12, padding: '6px 14px' }}>{statusLabel}</span>
          </div>
          <Field label="Title"><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Emergency department volunteering" required readOnly={!!open} /></Field>
          <Field label={`Goal statement${goal ? ` · v${goal.version}` : ''}`} hint="Specific and measurable: what you'll do, how often, and what 'done' looks like.">
            <textarea className="input" rows={5} value={text} onChange={e => setText(e.target.value)} required readOnly={!!open} placeholder={`e.g. ${placeholders[area]}`} style={{ borderRadius: 'var(--radius-md)', fontSize: 15, lineHeight: 1.5, minHeight: 130 }} />
          </Field>
          {revising && (
            <Field label="What changed?" hint={`Kept in the revision history so your advisor sees why v${goal.version + 1} differs.`}>
              <input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="Raised weekly target from 2 h to 4 h after falling behind pace" />
            </Field>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
            <div><div className="label-sm">Dated</div><div style={{ fontWeight: 600 }}>{goal ? fmtISO(goal.dated) : '—'}</div></div>
            <div><div className="label-sm">Advisor</div><div style={{ fontWeight: 600 }}>{s.profile.advisor_name || <span className="muted">Not named yet. Add them in Settings.</span>}</div></div>
          </div>
          {goal && goal.history.length > 0 && (
            <div>
              <div className="label-sm" style={{ marginBottom: 8 }}>Revision history</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {goal.history.map(h => (
                  <div key={h.v} className="history-row"><span style={{ fontFamily: 'var(--font-heading)' }}>v{h.v}</span><span>{h.note}</span><span className="text-muted num">{fmtISO(h.date)}</span></div>
                ))}
              </div>
            </div>
          )}
          {open && (
            <Notice>
              v{open.items[0]?.snapshot.version} is with {open.approver_name ? `${open.approver_name} (${open.approver_email})` : open.approver_email}, emailed {stamp(open.sent_at)}.
              Editing is locked until they answer or you cancel.{' '}
              <button type="button" className="link-btn" disabled={busy} onClick={() => void run(async () => setSendResult(await api.resendApproval(open.id)))}>Resend</button>{' · '}
              <button type="button" className="link-btn" disabled={busy} onClick={() => cancelRequest(open.id)}>Cancel request</button>
            </Notice>
          )}
          {goal?.status === 'returned' && decision && (
            <Notice kind="block">Sent back by {decision.request.responder_name} {stamp(decision.item.decided_at)}{decision.item.note ? `: “${decision.item.note}”` : '.'} Edit the goal and send it again.</Notice>
          )}
          {goal?.status === 'signed' && decision?.item.decision === 'approved' && !dirty && (
            <Notice kind="ok">v{goal.version} signed by {decision.request.responder_name} ({decision.request.approver_email}) {stamp(decision.item.decided_at)}. Editing the title or text starts a new version.</Notice>
          )}
          {selfSigned && !dirty && <Notice>Marked as signed before email approvals, so there is no advisor approval on file (self-reported). Editing it starts a new version you can send by email.</Notice>}
          {goal?.status === 'awaiting' && !open && <Notice>Marked as awaiting before email approvals; nothing was emailed. Send it by email to get a real signature.</Notice>}
          {canSend && needEmail && (
            <Field label="Advisor's email" hint="Saved to your profile. Your advisor signs by following the link in the email; no account needed.">
              <input className="input" type="email" value={advisorEmail} onChange={e => setAdvisorEmail(e.target.value)} placeholder="advisor@school.edu" />
            </Field>
          )}
          {sendResult?.sent.map(r => <Notice key={r.approver_email} kind="ok">Emailed {r.approver_email}.</Notice>)}
          {sendResult?.failed.map(r => <Notice key={r.approver_email} kind="block">Not sent to {r.approver_email}: {r.error}</Notice>)}
          {error && <Notice kind="block">{error}</Notice>}
          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            {canSend && <button type="button" className="btn btn-secondary" disabled={busy} onClick={send}>Email advisor for signature</button>}
            <button type="submit" className="btn btn-primary" disabled={busy || !!open || !dirty || !title.trim() || !text.trim()}>{busy ? 'Saving…' : revising ? `Save as v${goal!.version + 1}` : goal ? 'Save changes' : 'Save goal'}</button>
          </div>
        </form>
        </div>}
      </div>
    </section>
  );
}

const placeholders: Record<GoalArea, string> = {
  vps: 'Serve 400 hours across weekly 4-hour shifts in the hospital emergency department, moving from patient transport to the triage desk by year two.',
  pd: 'Reach JLPT N4 through 3 hours of weekly study outside coursework and sit the December exam.',
  pf: 'Build to 4 hours of weekly training: two climbing sessions, one trail run, and a monthly loaded hike.',
  exp: 'Plan and lead a five-day, four-night self-supported loop in the Sierra Nevada, including permits, food and safety planning.',
};
