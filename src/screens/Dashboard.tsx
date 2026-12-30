import { useEffect, useRef, useState } from 'react';
import type { ScreenProps } from '../App';
import { levelById, type AreaKey } from '../data';
import { hoursByArea, openRequestFor, timeline } from '../derive';
import { useSnapshot, useStore } from '../store';
import { Notice, fmtMins, useAsync } from '../components/ui';
import { LogPanel, restoreLogDraft, type SavedEntry } from '../log/LogPanel';
import { headline, jars, levelCard, pillText, sceneLabel } from '../homeModel';
import { Scene } from '../home/Scene';
import { HomeTabs, type HomeTab } from '../home/HomeTabs';
import { ThisWeek } from '../home/ThisWeek';
import { EntriesTab } from '../home/EntriesTab';
import { LevelsTab } from '../home/LevelsTab';
import { useViewport } from '../frame/Frame';
import { still } from '../motion/motion';

/** The tab last chosen, kept while the page is open. */
let lastTab: HomeTab = 'week';

export interface DashboardProps extends ScreenProps {
  /** Set while the Log hours panel is open (#/log), with the area from #/log/<area>. */
  log: { area?: AreaKey } | null;
  onCloseLog: () => void;
}

export function Dashboard({ go, log, onCloseLog }: DashboardProps) {
  const s = useSnapshot();
  const { api, session } = useStore();
  const viewport = useViewport();
  const { busy, error, run } = useAsync();
  const target = levelById(s.profile.target_level);
  const t = timeline(s.profile);
  const jarList = jars(s, target, t);
  const card = levelCard(s, target, t);
  const head = headline(hoursByArea(s), target);
  const [tab, setTabState] = useState<HomeTab>(lastTab);
  const setTab = (x: HomeTab) => { lastTab = x; setTabState(x); };
  const [openEntry, setOpenEntry] = useState<string | null>(null);
  const [editEntry, setEditEntry] = useState<string | null>(null);
  // Fix entry: the first returned entry, open in the Entries tab with its editor.
  const fixReturned = () => {
    const e = s.entries.find(x => x.status === 'returned' && !openRequestFor(s, { entryId: x.id }));
    setTab('entries');
    if (e) { setOpenEntry(e.id); setEditEntry(e.id); }
  };

  // After a save: the panel closes, the jars come into view, that area pulses, and the message offers Undo.
  const [saved, setSaved] = useState<(SavedEntry & { undone?: boolean; n: number }) | null>(null);
  const savedRef = useRef<HTMLDivElement>(null);
  const onSaved = (e: SavedEntry) => { setSaved({ ...e, n: (saved?.n ?? 0) + 1 }); onCloseLog(); };
  useEffect(() => {
    if (!saved || saved.undone) return;
    requestAnimationFrame(() => savedRef.current?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'nearest' }));
  }, [saved?.n]);  // once per save
  // A save that completes the target level: after a moment the level card opens with a chime (SPEC §9).
  // "Completes" means: earned now, and not earned without the entry just saved.
  const [celebrate, setCelebrate] = useState(0);
  const handled = useRef(0);
  const completedBySave = !!saved && !saved.undone && card.earned && s.entries.some(e => e.id === saved.id)
    && !levelCard({ ...s, entries: s.entries.filter(e => e.id !== saved.id) }, target, t).earned;
  useEffect(() => {
    if (!saved || !completedBySave || handled.current === saved.n) return;
    handled.current = saved.n;
    const n = saved.n, id = setTimeout(() => setCelebrate(n), still() ? 0 : 1500);
    return () => clearTimeout(id);
  }, [saved?.n, completedBySave]);  // eslint-disable-line react-hooks/exhaustive-deps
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
        pulse={saved && !saved.undone ? { area: saved.area, n: saved.n } : null} celebrate={celebrate} />
      {log && <LogPanel area={log.area} onClose={onCloseLog} onSaved={onSaved} />}

      <HomeTabs tab={tab} onTab={setTab} notice={<>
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
        {error && <Notice kind="block">{error}</Notice>}
      </>}>
        {tab === 'week' && <ThisWeek s={s} target={target} t={t} go={go} onFixReturned={fixReturned} />}
        {tab === 'entries' && <EntriesTab s={s} openId={openEntry} setOpenId={setOpenEntry} editId={editEntry} setEditId={setEditEntry} onLog={() => go('log')} />}
        {tab === 'levels' && <LevelsTab s={s} t={t} />}
      </HomeTabs>
    </section>
  );
}
