// Log hours (docs/redesign/SPEC.md §5): a panel over Home on the web, a sheet from the bottom
// on phones. Built on <dialog>, which dims the page, closes on Escape and keeps keyboard focus
// inside while it is open. It cannot itself be a <form>: ActivityForm, shown inside it, is one.
import { createPortal } from 'react-dom';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { AREAS, type AreaKey } from '../data';
import { activityById, minsToHours, timeline, type LogForm } from '../derive';
import { activitiesFor, activityShortName, freshLogForm, HOME_AREA_NAME, logDates, placeWarnings, type LogField } from '../homeModel';
import { errorMessage } from '../lib/supabase';
import { useSnapshot, useStore } from '../store';
import { useViewport } from '../frame/Frame';
import { ActivityForm, DurationInput, Notice, cleanDraft, emptyActivity, fmtMins } from '../components/ui';
import { SPRING, move } from '../motion/motion';

export interface SavedEntry { id: string; mins: number; activityName: string; area: AreaKey; form: LogForm }

// ─── What was typed, kept until the page is reloaded ─────────────────────────
let draft: { userId: string; form: LogForm } | null = null;
/** Put a form back as the draft (after Undo), so opening the panel again shows it. */
export const restoreLogDraft = (userId: string, form: LogForm) => { draft = { userId, form }; };

// ─── Which button opened the panel ───────────────────────────────────────────
// Safari doesn't focus a button when it is clicked, so remember the last one pressed too.
let lastPressed: { el: HTMLElement; at: number } | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', e => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('button, a');
    if (el) lastPressed = { el, at: Date.now() };
  }, true);
}
function findOpener(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && active.matches('button, a')) return active;
  return lastPressed && Date.now() - lastPressed.at < 2000 ? lastPressed.el : null;
}
/** Where focus goes back to: the opener if it is still on the page, else a Log hours button, else the page. */
function returnFocus(opener: HTMLElement | null) {
  const visible = (el: HTMLElement | null) => !!el && el.isConnected && el.getClientRects().length > 0;
  const target = [opener, ...['.side-log', '.topbar .btn-primary', '.tab-log'].map(sel => document.querySelector<HTMLElement>(sel))].find(visible)
    ?? document.getElementById('main');
  target?.focus();
}

/** Supabase's "Failed to fetch" in words a person can act on. */
const saveError = (e: unknown) => {
  const msg = errorMessage(e);
  return /failed to fetch|network|load failed/i.test(msg)
    ? 'Couldn’t reach the server, so nothing was saved. Check your connection and press Save again. What you typed is still here.'
    : `Nothing was saved: ${msg}`;
};

const FIELD_NAME: Record<LogField, string> = { activity: 'Activity', date: 'Date', time: 'Time', checks: 'the checkboxes' };
const SHOWN_ACTIVITIES = 4;
const PANEL_WIDTH = 380;

export interface LogPanelProps {
  /** From #/log/<area>: start on that area. */
  area?: AreaKey;
  onClose: () => void;
  onSaved: (saved: SavedEntry) => void;
}

export function LogPanel({ area, onClose, onSaved }: LogPanelProps) {
  const s = useSnapshot();
  const { api, session } = useStore();
  const userId: string = session?.user.id ?? '';
  const t = timeline(s.profile);
  const phone = useViewport() === 'phone';
  const titleId = useId();

  const [f, setF] = useState<LogForm>(() => {
    const kept = draft?.userId === userId ? draft.form : null;
    if (!kept) return freshLogForm(s, t, area);
    // A link to another area (#/log/vps) switches the area but keeps the time, date and note.
    const to = area ?? kept.area, act = activityById(s, kept.activityId);
    if (to === kept.area && act && !act.archived) return kept;
    return { ...kept, area: to, activityId: activitiesFor(s, to)[0]?.id ?? '', privateBiz: to === 'vps' && kept.privateBiz };
  });
  const set = (patch: Partial<LogForm>) => setF(x => ({ ...x, ...patch }));
  useEffect(() => { draft = { userId, form: f }; }, [f, userId]);

  const noActivities = !s.activities.some(a => !a.archived);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingNow = useRef(false);   // a second click lands before React re-renders
  const [error, setError] = useState<string | null>(null);

  const list = activitiesFor(s, f.area);
  const selected = activityById(s, f.activityId);
  const placed = placeWarnings(f, s, t);
  const blockedBy = (Object.keys(FIELD_NAME) as LogField[]).filter(k => placed[k].some(w => w.block));
  const canSave = !placed.blocked && !!selected && !saving;
  const dates = logDates(t);
  const dateChoice = picking ? 'pick' : f.date === dates.today ? 'today' : f.date === dates.yesterday ? 'yesterday' : 'pick';

  const pickArea = (key: AreaKey) => {
    setAdding(false); setShowAll(false);
    set({ area: key, activityId: activitiesFor(s, key)[0]?.id ?? '', privateBiz: key === 'vps' ? f.privateBiz : false });
  };

  const save = async () => {
    if (savingNow.current || !canSave || !selected) return;
    savingNow.current = true; setSaving(true); setError(null);
    try {
      const id = await api.addEntry({ activity_id: selected.id, date: f.date, hours: minsToHours(f.mins), description: f.desc.trim() || undefined });
      draft = null;
      onSaved({ id, mins: f.mins, activityName: activityShortName(selected), area: f.area, form: f });
    } catch (e) {
      setError(saveError(e));
    } finally {
      savingNow.current = false; setSaving(false);
    }
  };

  // ─── The dialog: open, close, Escape, the dimmed page, focus ───────────────
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [place, setPlace] = useState<CSSProperties>({});
  const closing = useRef(false);
  /** Where the opening button was, for the web panel to grow out of. */
  const from = useRef<DOMRect | null>(null);
  const close = () => { if (closing.current) return; closing.current = true; onClose(); };
  const closeRef = useRef(close);
  closeRef.current = close;

  useLayoutEffect(() => {
    const d = dialog.current!;
    opener.current = findOpener();
    // On the web the panel grows out of the button that opened it.
    if (!phone) {
      const r = opener.current?.getBoundingClientRect();
      from.current = r && r.width ? r : null;
      const vw = window.innerWidth, vh = window.innerHeight, w = Math.min(PANEL_WIDTH, vw - 32);
      const left = r ? Math.min(Math.max(16, r.left), vw - w - 16) : (vw - w) / 2;
      const top = r ? Math.min(Math.max(16, r.top), Math.max(16, vh - 600)) : Math.max(16, vh * 0.08);
      const origin = r ? `${r.left + r.width / 2 - left}px ${r.top + r.height / 2 - top}px` : '50% 0';
      // Height follows the window, so Save and Cancel stay in view if it gets shorter while the panel is open.
      const y = `min(${top}px, max(16px, 100dvh - 600px))`;
      setPlace({ left, top: y, width: w, maxHeight: `calc(100dvh - ${y} - 16px)`, transformOrigin: origin });
    }
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    title.current?.focus();
    const root = document.documentElement;
    if (phone) root.classList.add('sheet-open');
    const saved = opener.current;
    return () => {
      root.classList.remove('sheet-open');
      if (d.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
      requestAnimationFrame(() => returnFocus(saved));
    };
  }, []);  // placed once, when it opens

  // On the web the panel opens out of the button's outline (280ms) and its contents fade in (SPEC §9).
  // Nothing waits for it: the panel can be used straight away.
  useEffect(() => {
    const el = panel.current, b = from.current;
    if (phone || !el || !b || !place.width) return;
    from.current = null;
    const a = el.getBoundingClientRect(), px = (v: number) => Math.max(0, v).toFixed(1) + 'px';
    const start = `inset(${px(b.top - a.top)} ${px(a.right - b.right)} ${px(a.bottom - b.bottom)} ${px(b.left - a.left)} round 10px)`;
    move(el, [{ clipPath: start }, { clipPath: 'inset(0px 0px 0px 0px round 16px)' }], { duration: 280 });
    [...el.children].slice(1).forEach(c => move(c, [{ opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 200, delay: 70, fill: 'backwards' }));
  }, [place]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const d = dialog.current!;
    // Escape: the browser fires "cancel". Chrome can also close the dialog by itself on a second Escape.
    const onCancel = (e: Event) => { e.preventDefault(); closeRef.current(); };
    const onNativeClose = () => closeRef.current();
    d.addEventListener('cancel', onCancel);
    d.addEventListener('close', onNativeClose);
    return () => { d.removeEventListener('cancel', onCancel); d.removeEventListener('close', onNativeClose); };
  }, []);

  // ─── Phone: drag the sheet down to close it ────────────────────────────────
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onGrab = (e: ReactPointerEvent) => {
    if ((e.target as Element).closest('button, a, input, textarea')) return;
    drag.current = { y: e.clientY, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  // It follows the finger down; pulled up past its edge it stretches a little, then springs back (SPEC §9).
  const onDrag = (e: ReactPointerEvent) => {
    if (!drag.current || !panel.current) return;
    const raw = e.clientY - drag.current.y;
    drag.current.dy = raw >= 0 ? raw : -Math.min(36, Math.sqrt(-raw) * 3);
    panel.current.style.transform = `translateY(${drag.current.dy.toFixed(1)}px)`;
  };
  const onDrop = () => {
    const p = panel.current;
    if (!drag.current || !p) return;
    const far = drag.current.dy > 90;
    drag.current = null;
    const cur = p.style.transform || 'none';
    if (far) {
      const a = move(p, [{ transform: cur }, { transform: `translateY(${p.offsetHeight}px)` }], { duration: 180, fill: 'forwards' });
      if (a) a.onfinish = close; else close();
      return;
    }
    p.style.transform = '';
    if (cur !== 'none') move(p, [{ transform: cur }, { transform: 'none' }], { duration: 380, easing: SPRING });
  };

  const messages = (field: LogField) => placed[field].map(w => <Notice key={w.text} kind={w.block ? 'block' : 'info'}>{w.text}</Notice>);
  // Only a press that starts and ends on the dimmed page closes it (not a text selection dragged out of the panel).
  const downOnScrim = useRef(false);

  // Rendered at the end of <body>, so nothing on Home's layout can reach it.
  return createPortal(
    <dialog ref={dialog} className={`log-dialog ${phone ? 'as-sheet' : 'as-panel'}`} aria-labelledby={titleId}
      onPointerDown={e => { downOnScrim.current = e.target === e.currentTarget; }}
      onClick={e => { if (e.target === e.currentTarget && downOnScrim.current) close(); }}>
      <div ref={panel} className="log-panel" style={place}>
        <div className="log-head" onPointerDown={phone ? onGrab : undefined} onPointerMove={phone ? onDrag : undefined}
          onPointerUp={phone ? onDrop : undefined} onPointerCancel={phone ? onDrop : undefined}>
          {phone && <span className="log-grab" aria-hidden="true" />}
          <h2 id={titleId} ref={title} tabIndex={-1}>{noActivities ? 'Add your first activity' : 'Log hours'}</h2>
        </div>

        {noActivities ? (
          <div className="log-scroll">
            <p className="log-hint">Hours are logged to an activity, such as a weekly shift or a sport, with the adult who can confirm them.</p>
            <ActivityForm initial={emptyActivity(f.area)} submitLabel="Add activity" onCancel={close}
              onSubmit={async d => { const a = await api.addActivity(cleanDraft(d)); set({ area: a.area, activityId: a.id }); }} />
          </div>
        ) : (
          <>
            <div className="log-scroll">
              <fieldset className="log-field">
                <legend className="label-sm">Area</legend>
                <div className="log-opts">
                  {AREAS.map(a => (
                    <button key={a.key} type="button" className={`log-opt${f.area === a.key ? ' on' : ''}`} aria-pressed={f.area === a.key} onClick={() => pickArea(a.key)}>
                      {HOME_AREA_NAME[a.key]}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="log-field">
                <legend className="label-sm">Activity</legend>
                {list.length > 0 && (
                  <div className="log-opts">
                    {(showAll ? list : list.slice(0, SHOWN_ACTIVITIES)).map(a => (
                      <button key={a.id} type="button" className={`log-opt two-line${a.id === f.activityId ? ' on' : ''}`} aria-pressed={a.id === f.activityId} onClick={() => set({ activityId: a.id })}>
                        <span className="log-opt-name">{a.name}</span>
                        <span className="log-opt-sub">{a.validator_name ? 'Validator: ' + a.validator_name : 'No validator yet'}</span>
                      </button>
                    ))}
                  </div>
                )}
                {list.length > SHOWN_ACTIVITIES && !showAll && (
                  <button type="button" className="link-btn log-more" onClick={() => setShowAll(true)}>Show all {list.length}</button>
                )}
                {adding ? (
                  <div className="log-inline">
                    <ActivityForm initial={emptyActivity(f.area)} lockArea submitLabel="Add activity" onCancel={() => setAdding(false)}
                      onSubmit={async d => { const a = await api.addActivity(cleanDraft(d)); set({ activityId: a.id }); setAdding(false); }} />
                  </div>
                ) : (
                  <button type="button" className="link-btn log-more" onClick={() => setAdding(true)}>+ New activity</button>
                )}
                {messages('activity')}
              </fieldset>

              <fieldset className="log-field">
                <legend className="label-sm">Date</legend>
                <div className="log-row3">
                  <button type="button" className={`chip${dateChoice === 'today' ? ' on' : ''}`} aria-pressed={dateChoice === 'today'}
                    onClick={() => { setPicking(false); set({ date: dates.today }); }}>Today</button>
                  <button type="button" className={`chip${dateChoice === 'yesterday' ? ' on' : ''}`} aria-pressed={dateChoice === 'yesterday'} disabled={!dates.yesterdayOk}
                    onClick={() => { setPicking(false); set({ date: dates.yesterday }); }}>Yesterday</button>
                  <button type="button" className={`chip${dateChoice === 'pick' ? ' on' : ''}`} aria-pressed={dateChoice === 'pick'} aria-expanded={dateChoice === 'pick'}
                    onClick={() => setPicking(true)}>Pick a date</button>
                </div>
                {dateChoice === 'pick' && (
                  <input className="input" type="date" aria-label="Date of the session" value={f.date} min={dates.min} max={dates.max}
                    onChange={e => set({ date: e.target.value })} />
                )}
                {messages('date')}
              </fieldset>

              <div className="log-field" role="group" aria-labelledby={titleId + 'time'}>
                <span className="label-sm" id={titleId + 'time'}>Time</span>
                <DurationInput mins={f.mins} onChange={mins => set({ mins })} labelledBy={titleId + 'time'} />
                {messages('time')}
              </div>

              <label className="log-field">
                <span className="label-sm">What did you do? <span className="log-optional">Optional</span></span>
                <textarea className="input log-note" rows={2} value={f.desc} onChange={e => set({ desc: e.target.value })} aria-describedby={titleId + 'note'} />
                <span className="log-hint" id={titleId + 'note'}>Your validator reads this when they confirm the hours.</span>
              </label>

              <div className="log-field">
                <label className="toggle-row"><span>This was paid work</span>
                  <input type="checkbox" className="checkbox" checked={f.paid} onChange={() => set({ paid: !f.paid })} /></label>
                {f.area === 'vps' && (
                  <label className="toggle-row"><span>At a private business</span>
                    <input type="checkbox" className="checkbox" checked={f.privateBiz} onChange={() => set({ privateBiz: !f.privateBiz })} /></label>
                )}
                {messages('checks')}
              </div>
            </div>

            <div className="log-foot">
              {error && <Notice kind="block">{error}</Notice>}
              {blockedBy.length > 0 && !error && <p className="log-hint">To save, fix the message under {blockedBy.map(k => FIELD_NAME[k]).join(' and ')}.</p>}
              <button type="button" className="btn btn-primary btn-block log-save" onClick={() => void save()} disabled={!canSave}>
                {saving ? 'Saving…' : Number.isFinite(f.mins) && f.mins >= 1 ? `Save ${fmtMins(f.mins)}` : 'Save'}
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={close}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </dialog>,
    document.body,
  );
}

