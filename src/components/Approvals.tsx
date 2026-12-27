// Email approvals on the participant's side: sending, following up, and showing each decision.
import { useMemo, useState, type FormEvent } from 'react';
import { areaByKey } from '../data';
import { activityById, decisionFor, editedHours, isSelfReported, openRequestFor, sendableEntries, sessionWarnings, timeline, type Snapshot } from '../derive';
import { fmtDate, fmtDayMonth, parseISODate, toISODate } from '../lib/dates';
import { emailIn, isEmail } from '../lib/email';
import { useStore } from '../store';
import type { ApprovalRequest, Entry, SendResult } from '../types';
import { DurationInput, Field, Notice, useAsync } from './ui';

const stamp = (iso: string | null | undefined) => (iso ? fmtDate(new Date(iso)) : '—');
const expired = (r: ApprovalRequest) => !!r.expires_at && new Date(r.expires_at) < new Date();
const who = (r: ApprovalRequest) => r.approver_name ? `${r.approver_name} (${r.approver_email})` : r.approver_email;

function ResultNotices({ result }: { result: SendResult }) {
  return (
    <>
      {result.sent.map(r => <Notice key={'s' + r.approver_email} kind="ok">Emailed {r.approver_email} ({r.items} {r.items === 1 ? 'item' : 'items'}).</Notice>)}
      {result.failed.map(r => <Notice key={'f' + r.approver_email} kind="block">Not sent to {r.approver_email}: {r.error} Nothing was marked as sent.</Notice>)}
    </>
  );
}

/** Pick entries, fill in any missing validator emails, and send one email per validator. */
export function SendPanel({ s, onClose }: { s: Snapshot; onClose: () => void }) {
  const { api, session } = useStore();
  const sendable = useMemo(() => sendableEntries(s), [s]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(sendable.map(e => e.id)));
  const byActivity = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of sendable) m.set(e.activity_id, [...(m.get(e.activity_id) ?? []), e]);
    return [...m.entries()].map(([id, entries]) => ({ act: activityById(s, id)!, entries }));
  }, [s, sendable]);
  // Emails typed (or confirmed from the old contact field) for activities that have none yet.
  const [emails, setEmails] = useState<Record<string, string>>(() =>
    Object.fromEntries(byActivity.filter(g => !g.act.validator_email).map(g => [g.act.id, emailIn(g.act.validator_contact) ?? ''])));
  const [result, setResult] = useState<SendResult | null>(null);
  const { busy, error, run, setError } = useAsync();
  const noValidator = s.entries.filter(e => e.status === 'logged' && !activityById(s, e.activity_id)?.validator_name).length;
  const own = session?.user.email?.toLowerCase();

  const chosen = sendable.filter(e => picked.has(e.id));
  const needed = byActivity.filter(g => !g.act.validator_email && g.entries.some(e => picked.has(e.id)));
  const toggle = (id: string) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    for (const g of needed) {
      const v = (emails[g.act.id] ?? '').trim().toLowerCase();
      if (!isEmail(v)) { setError(`Enter an email address for ${g.act.validator_name}, the validator of ${g.act.name}.`); return; }
      if (v === own) { setError(`${v} is your own email. A validator has to be someone else.`); return; }
    }
    const typed = Object.fromEntries(needed.map(g => [g.act.id, emails[g.act.id].trim().toLowerCase()]));
    void run(async () => setResult(await api.sendEntries(chosen.map(e => e.id), typed)));
  };

  if (result) {
    return (
      <div className="card pad" style={{ gap: 'var(--space-3)' }}>
        <div className="card-kicker">Send for validation</div>
        <ResultNotices result={result} />
        <button className="btn btn-secondary" onClick={onClose} style={{ justifySelf: 'end' }}>Done</button>
      </div>
    );
  }

  return (
    <form className="card pad" style={{ gap: 'var(--space-3)' }} onSubmit={submit}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div className="card-kicker">Send for validation</div>
        <button type="button" className="link-btn small" onClick={onClose}>Close</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Each validator gets one email with a link. They approve or return each session themselves, and you'll see their answer here.
        Sent entries are locked until they answer or you cancel.
      </p>
      {sendable.length === 0 && <Notice>Nothing to send right now.</Notice>}
      {byActivity.map(({ act, entries }) => (
        <div key={act.id} style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontWeight: 600 }}>{act.name} <span className="muted" style={{ fontWeight: 400 }}>· {act.validator_name}{act.validator_email ? ` · ${act.validator_email}` : ''}</span></div>
          {!act.validator_email && entries.some(e => picked.has(e.id)) && (
            <Field label={`${act.validator_name}'s email`} hint={emailIn(act.validator_contact) && emails[act.id] === emailIn(act.validator_contact)
              ? 'Taken from the contact you saved for this validator. Check it before sending.' : 'Saved to this activity for next time.'}>
              <input className="input" type="email" value={emails[act.id] ?? ''} onChange={e => setEmails(x => ({ ...x, [act.id]: e.target.value }))} placeholder="name@organization.org" required />
            </Field>
          )}
          {entries.map(e => (
            <label key={e.id} className="row small" style={{ gap: 8 }}>
              <input type="checkbox" className="checkbox" checked={picked.has(e.id)} onChange={() => toggle(e.id)} />
              <span className="num">{fmtDayMonth(parseISODate(e.date)!)}</span> · {e.hours} h{e.description ? ` · ${e.description}` : ''}
              {e.status === 'returned' && <span className="tag tag-accent">Returned</span>}
            </label>
          ))}
        </div>
      ))}
      {noValidator > 0 && <Notice>{noValidator} logged {noValidator === 1 ? 'entry has' : 'entries have'} no validator yet. Add one to the activity in Settings to send {noValidator === 1 ? 'it' : 'them'}.</Notice>}
      {error && <Notice kind="block">{error}</Notice>}
      <button type="submit" className="btn btn-primary" disabled={busy || chosen.length === 0} style={{ justifySelf: 'end' }}>
        {busy ? 'Sending…' : `Email ${new Set(chosen.map(e => activityById(s, e.activity_id)?.validator_email ?? e.activity_id)).size === 1 ? 'validator' : 'validators'} (${chosen.length} ${chosen.length === 1 ? 'entry' : 'entries'})`}
      </button>
    </form>
  );
}

/** Requests still waiting, with resend and cancel, and the latest answers. */
export function ApprovalRequests({ s }: { s: Snapshot }) {
  const { api } = useStore();
  const { busy, error, run } = useAsync();
  const [result, setResult] = useState<SendResult | null>(null);
  const open = s.approvals.filter(r => r.status === 'sent');
  const answered = s.approvals.filter(r => r.status === 'completed').slice(0, 3);
  if (!open.length && !answered.length) return null;
  const label = (r: ApprovalRequest) => r.kind === 'goal'
    ? `${r.items[0]?.snapshot.title || 'Goal'} (v${r.items[0]?.snapshot.version ?? 1})`
    : `${r.items.length} ${r.items.length === 1 ? 'session' : 'sessions'}, ${Math.round(r.items.reduce((n, i) => n + (i.snapshot.hours ?? 0), 0) * 100) / 100} h`;
  return (
    <div className="card pad" style={{ gap: 'var(--space-2)' }}>
      <div className="card-kicker">Approvals</div>
      {open.map(r => (
        <div key={r.id} className="row" style={{ justifyContent: 'space-between', fontSize: 13.5 }}>
          <span>
            <strong>{label(r)}</strong> · waiting on {who(r)}
            <div className="small muted">Sent {stamp(r.sent_at)} · {expired(r) ? 'link expired, resend or cancel' : `link expires ${stamp(r.expires_at)}`}</div>
          </span>
          <span className="row" style={{ gap: 8 }}>
            <button className="link-btn small" disabled={busy} onClick={() => void run(async () => setResult(await api.resendApproval(r.id)))}>Resend</button>
            <button className="link-btn small" disabled={busy} onClick={() => { if (confirm('Cancel this request? The link stops working and the items unlock.')) void run(() => api.cancelApproval(r.id)); }}>Cancel</button>
          </span>
        </div>
      ))}
      {answered.map(r => {
        const ok = r.items.filter(i => i.decision === 'approved').length, back = r.items.length - ok;
        return (
          <div key={r.id} className="small" style={{ color: 'var(--color-neutral-700)' }}>
            {r.responder_name} ({r.approver_email}) answered {stamp(r.responded_at)}: {label(r)}, {ok} approved{back ? `, ${back} returned` : ''}.
          </div>
        );
      })}
      {result && <ResultNotices result={result} />}
      {error && <Notice kind="block">{error}</Notice>}
    </div>
  );
}

/** One line under an entry's status: who approved or returned it, or that it is self-reported. */
export function EntryApproval({ s, e }: { s: Snapshot; e: Entry }) {
  if (isSelfReported(e)) return <div className="small muted">Self-reported, no validator approval on file</div>;
  const open = openRequestFor(s, { entryId: e.id });
  if (open) return <div className="small muted">Emailed to {open.approver_email} {stamp(open.sent_at)}</div>;
  if (e.status === 'sent') return <div className="small muted">Marked sent before email approvals; send it by email</div>;
  const d = decisionFor(s, e.approval_item_id);
  if (!d || !d.item.decision) return null;
  return (
    <div className="small muted">
      {d.item.decision === 'approved' ? 'Approved' : 'Returned'} by {d.request.responder_name} ({d.request.approver_email}) {stamp(d.item.decided_at)}
      {d.item.note && <div style={{ color: 'var(--color-text)' }}>“{d.item.note}”</div>}
    </div>
  );
}

/** Inline editor for a logged or returned entry. Same date, duration and daily-total rules as the Log screen. */
export function EntryEditor({ s, e, onDone }: { s: Snapshot; e: Entry; onDone: () => void }) {
  const { api } = useStore();
  const area = activityById(s, e.activity_id)?.area;
  const choices = s.activities.filter(a => a.id === e.activity_id || (!a.archived && a.area === area));
  const [f, setF] = useState({ activity_id: e.activity_id, date: e.date, mins: Math.round(Number(e.hours) * 60), description: e.description ?? '' });
  const { busy, error, run } = useAsync();
  const warnings = sessionWarnings(s, timeline(s.profile), f.date, f.mins, e.id);
  const blocked = warnings.some(w => w.block);
  const returned = e.status === 'returned' ? decisionFor(s, e.approval_item_id) : null;
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (blocked) return;
    void run(async () => { await api.updateEntry(e.id, { activity_id: f.activity_id, date: f.date, hours: editedHours(f.mins, Number(e.hours)), description: f.description.trim() || null }); onDone(); });
  };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', alignItems: 'end' }}>
      {returned?.item.decision === 'returned' && (
        <div style={{ gridColumn: '1 / -1' }}>
          <Notice kind="block">Returned by {returned.request.responder_name ?? returned.request.approver_email}{returned.item.note ? `: “${returned.item.note}”` : '.'} Fix the entry, save it, then send it again.</Notice>
        </div>
      )}
      <Field label="Date"><input className="input" type="date" required value={f.date} max={toISODate(new Date())} min={s.profile.registered_on ?? undefined} onChange={x => setF({ ...f, date: x.target.value })} /></Field>
      <div style={{ display: 'grid', gap: 5, gridColumn: 'span 2' }}>
        <span className="label-sm" id={`dur-${e.id}`}>Duration</span>
        <DurationInput mins={f.mins} onChange={mins => setF(x => ({ ...x, mins }))} presets={false} labelledBy={`dur-${e.id}`} />
      </div>
      <Field label="Activity">
        <select className="input" value={f.activity_id} onChange={x => setF({ ...f, activity_id: x.target.value })}>
          {choices.map(a => <option key={a.id} value={a.id}>{a.name} · {areaByKey(a.area).label}</option>)}
        </select>
      </Field>
      <Field label="What you did"><input className="input" value={f.description} onChange={x => setF({ ...f, description: x.target.value })} /></Field>
      {warnings.map(w => <div key={w.text} style={{ gridColumn: '1 / -1' }}><Notice kind={w.block ? 'block' : 'info'}>{w.text}</Notice></div>)}
      {error && <div style={{ gridColumn: '1 / -1' }}><Notice kind="block">{error}</Notice></div>}
      <div className="row" style={{ gridColumn: '1 / -1', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy || blocked}>{busy ? 'Saving…' : 'Save entry'}</button>
      </div>
    </form>
  );
}
