// The Entries tab (SPEC §6): newest first, seven then Show all. Pressing a row opens it in place
// with the full note and its approval, plus Edit and Delete when it can still change.
// A wide table on the web; stacked rows on phones (same markup, CSS grid).
import { useEffect, useState } from 'react';
import { activityById, type Snapshot } from '../derive';
import { entryLock, entryStatus, fmtStoredHours, returnNote } from '../homeModel';
import { fmtDayMonth, parseISODate } from '../lib/dates';
import { useStore } from '../store';
import { Notice, useAsync } from '../components/ui';
import { EntryApproval, EntryEditor, SendPanel } from '../components/Approvals';
import { askConfirm } from '../components/ConfirmDialog';

const SHOWN = 7;

export interface EntriesTabProps {
  s: Snapshot;
  /** The open row; Fix entry sets it to the first returned entry. */
  openId: string | null;
  setOpenId: (id: string | null) => void;
  /** Open the editor at once (Fix entry). */
  editId: string | null;
  setEditId: (id: string | null) => void;
  onLog: () => void;
}

export function EntriesTab({ s, openId, setOpenId, editId, setEditId, onLog }: EntriesTabProps) {
  const { api } = useStore();
  const { busy, error, run } = useAsync();
  const [showAll, setShowAll] = useState(false);
  const [sendAgain, setSendAgain] = useState<string | null>(null);   // a fixed returned entry, ready to go back
  const [sending, setSending] = useState<string | null>(null);
  const openIndex = s.entries.findIndex(e => e.id === openId);
  // An entry opened from This week may be further down than the first seven.
  useEffect(() => { if (openIndex >= SHOWN) setShowAll(true); }, [openIndex]);
  useEffect(() => {
    if (openId) requestAnimationFrame(() => document.getElementById('entry-' + openId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, [openId]);
  const rows = showAll ? s.entries : s.entries.slice(0, SHOWN);

  if (s.entries.length === 0) {
    return <p className="week-empty">No entries yet. <button type="button" className="link-btn" onClick={onLog}>Log your first hours</button></p>;
  }

  return (
    <div className="entries">
      <div className="entry-row entry-head" aria-hidden="true">
        <span>Date</span><span>Activity</span><span className="num-col">Hours</span><span>Validator</span><span>Status</span>
      </div>
      <ul className="entry-list">
        {rows.map(e => {
          const act = activityById(s, e.activity_id);
          const date = parseISODate(e.date);
          const st = entryStatus(s, e);
          const open = openId === e.id;
          const lock = entryLock(s, e);
          const note = returnNote(s, e);
          return (
            <li key={e.id} id={'entry-' + e.id} className={`entry${open ? ' open' : ''}`}>
              <button type="button" className="entry-row" aria-expanded={open} onClick={() => { setOpenId(open ? null : e.id); setEditId(null); setSendAgain(null); setSending(null); }}>
                <span className="entry-date num">{date ? fmtDayMonth(date) : e.date}</span>
                <span className="entry-what">
                  <span className="entry-act">{act?.name ?? 'Activity removed'}</span>
                  {e.description && <span className="entry-note">{e.description}</span>}
                </span>
                <span className="entry-hours num-col num">{fmtStoredHours(e.hours)} h</span>
                <span className="entry-validator">{act?.validator_name ?? 'No validator yet'}</span>
                <span className={`tag status-${st.tone}`}>{st.words}</span>
              </button>
              {open && (
                <div className="entry-body reveal">
                  {editId === e.id ? (
                    <EntryEditor s={s} e={e} onDone={() => setEditId(null)} onSaved={() => { if (e.status === 'returned') setSendAgain(e.id); }} />
                  ) : (
                    <>
                      {note && <Notice kind="block">Sent back by the validator: “{note}”</Notice>}
                      {e.description && <p className="entry-full-note">{e.description}</p>}
                      <EntryApproval s={s} e={e} />
                      {sendAgain === e.id && sending !== e.id && (
                        <Notice kind="ok">Saved. It goes back to the validator only when you send it. <button type="button" className="link-btn" onClick={() => setSending(e.id)}>Send again</button></Notice>
                      )}
                      {sending === e.id && <SendPanel s={s} only={[e.id]} onClose={() => { setSending(null); setSendAgain(null); }} />}
                      {lock ? <p className="entry-lock">{lock}</p> : sending !== e.id && (
                        <div className="entry-actions">
                          <button type="button" className="btn btn-secondary" onClick={() => setEditId(e.id)}>Edit</button>
                          <button type="button" className="btn btn-ghost" disabled={busy}
                            onClick={() => void askConfirm({ title: 'Delete this entry?', body: 'Its hours come off your totals. This can’t be undone.', confirm: 'Delete entry', danger: true }).then(ok => { if (ok) void run(async () => { await api.deleteEntry(e.id); setOpenId(null); }); })}>Delete</button>
                        </div>
                      )}
                      {error && <Notice kind="block">{error}</Notice>}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {s.entries.length > SHOWN && (
        <button type="button" className="link-btn week-more" onClick={() => setShowAll(x => !x)}>{showAll ? 'Show fewer' : `Show all ${s.entries.length}`}</button>
      )}
    </div>
  );
}
