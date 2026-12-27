import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ScreenProps } from '../App';
import { ENTRY_STATUS, areaByKey, levelById, type AreaKey, type LevelId } from '../data';
import { activityById, expeditionSummary, gate, hoursByArea, ladder, openRequestFor, sendableEntries, tasks, timeline } from '../derive';
import { fmtDate, fmtDayMonth, parseISODate } from '../lib/dates';
import { useSnapshot, useStore } from '../store';
import { Bar, CheckIcon, Notice, fmtMins, useAsync, useCountUp } from '../components/ui';
import { LogPanel, restoreLogDraft, type SavedEntry } from '../log/LogPanel';
import { headline, jars, levelCard, pillText, sceneLabel } from '../homeModel';
import { Scene } from '../home/Scene';
import { useViewport } from '../frame/Frame';
import { GettingStarted } from '../components/GettingStarted';
import { ApprovalRequests, EntryApproval, EntryEditor, SendPanel } from '../components/Approvals';
import { Requests } from './Friends';

export interface DashboardProps extends ScreenProps {
  /** Set while the Log hours panel is open (#/log), with the area from #/log/<area>. */
  log: { area?: AreaKey } | null;
  onCloseLog: () => void;
}

export function Dashboard({ go, log, onCloseLog }: DashboardProps) {
  const s = useSnapshot();
  const { api, social, session } = useStore();
  const viewport = useViewport();
  const { busy, error, run } = useAsync();
  const target = levelById(s.profile.target_level);
  const t = timeline(s.profile);
  const jarList = jars(s, target, t);
  const card = levelCard(s, target, t);
  const head = headline(hoursByArea(s), target);
  const steps = ladder(s, t);
  const g = gate(target, t);
  const exp = expeditionSummary(s, target);
  const todo = tasks(s, target, t);
  const pending = s.entries.filter(e => e.status !== 'validated').length;
  const sendable = sendableEntries(s);
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const recent = showAll ? s.entries : s.entries.slice(0, 7);
  const sendRef = useRef<HTMLDivElement>(null);
  // The "Send entries for validation" to-do opens the send panel here instead of navigating.
  const startSend = () => {
    setSending(true);
    requestAnimationFrame(() => sendRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  // The "entries were returned" to-do opens the editor on the first returned entry.
  const fixReturned = () => {
    const i = s.entries.findIndex(e => e.status === 'returned' && !openRequestFor(s, { entryId: e.id }));
    if (i < 0) return;
    if (i >= 7) setShowAll(true);
    setEditingId(s.entries[i].id);
    requestAnimationFrame(() => document.getElementById('entry-' + s.entries[i].id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  // A level card changes the target at once; the previous one stays one click away.
  const [levelUndo, setLevelUndo] = useState<{ from: LevelId; to: LevelId } | null>(null);
  const pickLevel = (id: LevelId) => {
    const from = s.profile.target_level as LevelId;
    if (id === from) return;
    void run(async () => { await api.updateProfile({ target_level: id }); setLevelUndo({ from, to: id }); });
  };
  const undoLevel = () => {
    if (!levelUndo) return;
    const { from } = levelUndo;
    void run(async () => { await api.updateProfile({ target_level: from }); setLevelUndo(null); });
  };

  // After a save: the panel closes, the jars come into view, that area pulses, and the message offers Undo.
  const [saved, setSaved] = useState<(SavedEntry & { undone?: boolean; n: number }) | null>(null);
  const savedRef = useRef<HTMLDivElement>(null);
  const onSaved = (e: SavedEntry) => { setSaved({ ...e, n: (saved?.n ?? 0) + 1 }); onCloseLog(); };
  useEffect(() => {
    if (!saved || saved.undone) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => savedRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }));
  }, [saved?.n]);  // once per save
  const undoSave = () => {
    if (!saved) return;
    void run(async () => {
      await api.deleteEntry(saved.id);
      if (session) restoreLogDraft(session.user.id, saved.form);   // Log hours opens with it again, ready to fix
      setSaved({ ...saved, undone: true });
    });
  };

  return (
    <section className="screen" aria-label="Dashboard">
      <Scene layout={viewport === 'phone' ? 'phone' : 'web'} headline={head.text} pill={pillText(target, card.earned)}
        level={target.id} levelName={target.name} jars={jarList} card={card} label={sceneLabel(jarList)}
        hasDeadline={!!t.deadline} empty={s.entries.length === 0} onSettings={() => go('settings')} onLog={() => go('log')}
        pulse={saved && !saved.undone ? { area: saved.area, n: saved.n } : null} />
      <div ref={savedRef} className="saved-line" role="status">
        {saved && (saved.undone ? (
          <span>Removed {fmtMins(saved.mins)} from {saved.activityName}. What you typed is back in <button className="link-btn" onClick={() => go('log')}>Log hours</button>.</span>
        ) : (
          <span>
            Saved {fmtMins(saved.mins)} to {saved.activityName}.{' '}
            <button className="link-btn" disabled={busy} onClick={undoSave}>Undo</button>{' · '}
            <button className="link-btn" onClick={() => go('friends', 'entry:' + saved.id)}>Share with friends</button>
          </span>
        ))}
      </div>
      {log && <LogPanel area={log.area} onClose={onCloseLog} onSaved={onSaved} />}

      {social.requests.length > 0 && <Requests />}

      <GettingStarted snapshot={s} friendCount={social.friends.length} go={go} />

      <div className="ladder">
        {steps.map(lv => (
          <button key={lv.id} className="ladder-step" onClick={() => pickLevel(lv.id)} aria-pressed={lv.isTarget} disabled={busy}
            style={{ '--step-border': lv.isTarget ? 'var(--color-accent)' : 'transparent', '--step-bg': lv.earned ? 'var(--color-accent-2-100)' : 'var(--color-surface)' } as CSSProperties}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span style={{ fontFamily: 'var(--font-heading)', fontSize: 15, lineHeight: 1.2 }}>{lv.short}</span>
              {lv.earned && <CheckIcon />}
            </div>
            <div className="small muted num">{lv.reqs}</div>
            <div className="small muted">{lv.expText} · {lv.monthsText}</div>
            <div className="small" style={{ marginTop: 4, color: lv.earned ? 'var(--color-accent-2-700)' : lv.isTarget ? 'var(--color-text)' : 'var(--color-neutral-700)' }}>{lv.status}</div>
          </button>
        ))}
      </div>
      {levelUndo && levelUndo.to === s.profile.target_level && (
        <Notice kind="ok">
          Target changed from {levelById(levelUndo.from).name} to {levelById(levelUndo.to).name}.{' '}
          <button className="link-btn" disabled={busy} onClick={undoLevel}>Undo</button>{' · '}
          <button className="link-btn" onClick={() => setLevelUndo(null)}>Dismiss</button>
        </Notice>
      )}
      {error && <Notice kind="block">{error}</Notice>}

      <div className="grid-auto wide">
        <div className="card pad">
          <div className="card-kicker">Time gate</div>
          <div className="stat"><CountUp className="big" style={{ fontSize: 36 }} value={t.monthsElapsed} /><span className="muted">of {target.months} months since registration</span></div>
          <Bar value={g.pct} color="var(--color-accent-2)" />
          <p className="card-body plain">{g.text}</p>
        </div>
        <div className="card pad" style={{ background: 'var(--raised)' }}>
          <div className="card-kicker">Deadline · 24th birthday</div>
          {t.deadline ? (
            <>
              <div className="stat"><CountUp className="big" style={{ fontSize: 36 }} value={t.daysLeft} /><span className="muted">days left · {fmtDate(t.deadline)}</span></div>
              <Bar value={t.timePct} />
              <p className="card-body plain">{t.timePct}% of the window between registration and your 24th birthday has passed. Everything, including the expedition and advisor sign-off, must be complete by then.</p>
            </>
          ) : (
            <p className="card-body plain">Add your date of birth in <button className="link-btn" onClick={() => go('settings')}>Settings</button> to see the deadline and pace math.</p>
          )}
        </div>
        <div className="card pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><div className="card-kicker">Expedition</div><span className={`tag ${exp.tagClass}`}>{exp.status}</span></div>
          <div className="card-title">{exp.name}</div>
          <p className="card-body plain">{exp.detail}</p>
          <div className="card-meta">{exp.meta}</div>
        </div>
      </div>

      <div>
        <div className="section-head">
          <h4>This week</h4>
          <span className="text-muted small">{todo.length ? `${todo.filter(x => x.urgent).length} urgent · ${todo.length} open` : 'Nothing outstanding'}</span>
        </div>
        {todo.length === 0 ? (
          <div className="card pad"><p className="card-body plain">All caught up. Log a session or check on your friends.</p></div>
        ) : (
          <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
            {todo.map(task => (
              <button key={task.id} className={`task${task.urgent ? ' today' : ''}`} onClick={() => task.id === 'send' ? startSend() : task.id === 'returned' ? fixReturned() : go(task.screen)} style={{ font: 'inherit', color: 'inherit', textAlign: 'left', gridTemplateColumns: '1fr auto' }}>
                <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 600 }}>{task.title}</span>
                  <span className="muted" style={{ fontSize: 12.5 }}>{task.sub}</span>
                </span>
                <span className="nowrap" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {task.urgent && <span className="tag tag-accent" style={{ fontWeight: 600 }}>Now</span>}
                  <span className="text-muted small">{task.id === 'send' ? 'Start' : task.id === 'returned' ? 'Fix' : SCREEN_NAMES[task.screen]} →</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="section-head">
          <h4>Recent entries</h4>
          <span className="row" style={{ gap: 8 }}>
            <span className="text-muted small">{pending} awaiting validation</span>
            {sendable.length > 0 && !sending && <button className="btn btn-secondary" disabled={busy} onClick={() => setSending(true)} style={{ padding: '4px 12px', fontSize: 13 }}>Send {sendable.length} for validation</button>}
          </span>
        </div>
        <div ref={sendRef} className="stack" style={{ marginBottom: 'var(--space-3)', scrollMarginTop: 80 }}>
          {sending && <SendPanel s={s} onClose={() => setSending(false)} />}
          <ApprovalRequests s={s} />
        </div>
        {s.entries.length === 0 ? (
          <div className="card pad"><p className="card-body plain">No sessions yet. <button className="link-btn" onClick={() => go('log')}>Log your first one</button> — anything since {fmtDate(t.registered)} counts.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Activity</th><th>Area</th><th style={{ textAlign: 'right' }}>Hours</th><th>Validator</th><th>Status</th><th /></tr></thead>
              <tbody>
                {recent.map(e => {
                  const act = activityById(s, e.activity_id);
                  const date = parseISODate(e.date);
                  const [label, tagClass] = ENTRY_STATUS[e.status];
                  const editable = (e.status === 'logged' || e.status === 'returned') && !openRequestFor(s, { entryId: e.id });
                  return (
                    <Fragment key={e.id}>
                    <tr id={'entry-' + e.id} style={{ scrollMarginTop: 80 }}>
                      <td className="nowrap num">{date ? fmtDayMonth(date) : e.date}</td>
                      <td>{act?.name ?? '—'}{e.description && <div className="small muted">{e.description}</div>}</td>
                      <td className="text-muted">{act ? areaByKey(act.area).label : '—'}</td>
                      <td className="num" style={{ textAlign: 'right' }}>{e.hours}</td>
                      <td className="text-muted" style={{ fontSize: 13 }}>{act?.validator_name ?? '— none set'}</td>
                      <td><span className={`tag ${tagClass}`}>{label}</span><EntryApproval s={s} e={e} /></td>
                      <td style={{ textAlign: 'right' }} className="nowrap">
                        {editable && editingId !== e.id && <button className="link-btn small" onClick={() => setEditingId(e.id)}>Edit</button>}
                        {editable && <> <button className="link-btn small" disabled={busy} onClick={() => { if (confirm('Delete this entry?')) void run(() => api.deleteEntry(e.id)); }}>Delete</button></>}
                      </td>
                    </tr>
                    {editingId === e.id && <tr><td colSpan={7}><EntryEditor s={s} e={e} onDone={() => setEditingId(null)} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {s.entries.length > 7 && <button className="btn btn-ghost" onClick={() => setShowAll(x => !x)} style={{ marginTop: 8, fontFamily: 'var(--font-body)', fontSize: 13 }}>{showAll ? 'Show fewer' : `Show all ${s.entries.length}`}</button>}
          </div>
        )}
      </div>
    </section>
  );
}

const SCREEN_NAMES = { dash: 'Dashboard', log: 'Log', goals: 'Goals', exp: 'Expedition', friends: 'Friends', friend: 'Friend', book: 'Record book', resources: 'Resources', settings: 'Settings' } as const;

function CountUp({ value, decimals = 0, className, style }: { value: number; decimals?: number; className?: string; style?: CSSProperties }) {
  const shown = useCountUp(value, decimals);
  return <span className={className} style={style}>{shown}</span>;
}
