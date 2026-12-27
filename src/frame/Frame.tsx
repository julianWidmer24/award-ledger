// The page frame around every signed-in screen (docs/redesign/SPEC.md §4): a sidebar on the
// web, a bottom bar on phones, a "Skip to content" link, and a bar for a failed refresh.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Screen } from '../data';
import { usePref } from '../store';
import { Avatar, Logo } from '../components/ui';

type Go = (s: Screen, param?: string) => void;

// ─── Icons (from the reference design, 1.8 stroke) ───────────────────────────
const ICONS = {
  dash: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  goals: 'M5 21V4h12l-2 4 2 4H5',
  exp: 'M12 4L3 20h18zM12 11l-4 9h8z',
  friends: 'M8 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 010 6M17 14c3 0 5 2 5 5',
  book: 'M5 4h13v16H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h11M9 8h5',
  resources: 'M4 7h6l2 2h8v10H4z',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5',
  panel: 'M4 5h16v14H4zM9.5 5v14',
} as const;

function NavIcon({ d, size = 20, width = 1.8 }: { d: string; size?: number; width?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** A small count for things waiting on the person. The number is read out with words. */
function Count({ n }: { n: number }) {
  if (!n) return null;
  return <><span className="nav-count" aria-hidden="true">{n > 9 ? '9+' : n}</span><span className="sr-only">, {n} waiting</span></>;
}

// ─── Which layout the window calls for ───────────────────────────────────────
type Viewport = 'phone' | 'medium' | 'wide';
const PHONE = '(max-width: 720px)';
const MEDIUM = '(max-width: 1000px)';
const currentViewport = (): Viewport =>
  window.matchMedia(PHONE).matches ? 'phone' : window.matchMedia(MEDIUM).matches ? 'medium' : 'wide';

export function useViewport(): Viewport {
  const [v, setV] = useState<Viewport>(currentViewport);
  useEffect(() => {
    const lists = [window.matchMedia(PHONE), window.matchMedia(MEDIUM)];
    const update = () => setV(currentViewport());
    lists.forEach(l => l.addEventListener('change', update));
    return () => lists.forEach(l => l.removeEventListener('change', update));
  }, []);
  return v;
}

// ─── Menu entries ────────────────────────────────────────────────────────────
interface Item { key: Screen; label: string; icon: string }
const MAIN: Item[] = [
  { key: 'dash', label: 'Home', icon: ICONS.dash },
  { key: 'goals', label: 'Goals', icon: ICONS.goals },
  { key: 'exp', label: 'Expedition', icon: ICONS.exp },
  { key: 'friends', label: 'Friends', icon: ICONS.friends },
  { key: 'book', label: 'Record book', icon: ICONS.book },
];
const EXTRA: Item[] = [
  { key: 'resources', label: 'Resources', icon: ICONS.resources },
  { key: 'settings', label: 'Settings', icon: ICONS.settings },
];
/** Phone: what lives behind More. */
const MORE: Item[] = [MAIN[2], MAIN[4], ...EXTRA];

const hrefFor = (s: Screen) => (s === 'dash' ? '#' : `#/${s}`);
/** Friends stays highlighted on a friend's profile, and Home under the Log hours panel. */
const isCurrent = (item: Screen, screen: Screen) => item === screen || (item === 'friends' && screen === 'friend') || (item === 'dash' && screen === 'log');

export interface FrameProps {
  screen: Screen;
  go: Go;
  name: string;
  avatarUrl: string | null;
  /** Waiting friend requests and trip invitations. */
  counts: { friends: number; exp: number };
  /** Set when a refresh failed while data is on screen. */
  refresh: { onRetry: () => void; busy: boolean } | null;
  wide?: boolean;
  busy?: boolean;
  children: ReactNode;
}

export function Frame({ screen, go, name, avatarUrl, counts, refresh, wide, busy, children }: FrameProps) {
  const viewport = useViewport();
  const [pref, setPref] = usePref<'shown' | 'hidden'>('sidebar', 'shown');
  const [overlay, setOverlay] = useState(false);   // 721–1000px: open over the page
  const showButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);

  const sidebarOpen = viewport === 'wide' ? pref === 'shown' : viewport === 'medium' && overlay;
  const topbar = viewport !== 'phone' && (viewport === 'medium' || pref === 'hidden');

  const showSidebar = () => (viewport === 'wide' ? setPref('shown') : setOverlay(true));
  const hideSidebar = () => {
    if (viewport === 'wide') setPref('hidden'); else setOverlay(false);
    requestAnimationFrame(() => showButton.current?.focus());
  };

  // The overlay closes on navigation, on a wider window, and on Escape; it takes focus when it opens.
  useEffect(() => setOverlay(false), [screen, viewport]);
  useEffect(() => {
    if (!overlay) return;
    sidebar.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideSidebar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay]);  // hideSidebar only reads the viewport, which also closes the overlay when it changes

  const link = (item: Item, onPick?: () => void) => (
    <a key={item.key} href={hrefFor(item.key)} className="nav-link" aria-current={isCurrent(item.key, screen) ? 'page' : undefined}
      onClick={e => { e.preventDefault(); onPick?.(); go(item.key); }}>
      <NavIcon d={item.icon} /><span>{item.label}</span>
      {item.key === 'friends' && <Count n={counts.friends} />}
      {item.key === 'exp' && <Count n={counts.exp} />}
    </a>
  );

  return (
    <div className="frame">
      <a className="skip-link" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>

      {sidebarOpen && (
        <>
          {viewport === 'medium' && <button className="side-scrim" aria-label="Close the menu" tabIndex={-1} onClick={hideSidebar} />}
          <nav ref={sidebar} className="sidebar" aria-label="Main">
            <div className="side-head">
              <span className="nav-brand"><Logo size={24} /></span>
              <button className="icon-btn" onClick={hideSidebar} aria-label="Hide the sidebar" title="Hide the sidebar"><NavIcon d={ICONS.panel} size={22} /></button>
            </div>
            <button className="btn btn-primary side-log" onClick={() => go('log')}>Log hours</button>
            {MAIN.map(item => link(item))}
            <div className="side-rule" role="separator" />
            {EXTRA.map(item => link(item))}
            <a href={hrefFor('settings')} className="nav-link side-me" onClick={e => { e.preventDefault(); go('settings'); }} aria-label={`${name}, settings and profile`}>
              <Avatar name={name} url={avatarUrl} size={32} style={{ background: 'var(--color-accent-2-200)', color: 'var(--text)' }} />
              <span>{name}</span>
            </a>
          </nav>
        </>
      )}

      <div className="frame-main">
        {topbar && (
          <div className="topbar">
            <button ref={showButton} className="icon-btn" onClick={showSidebar} aria-label="Show the sidebar" title="Show the sidebar" aria-expanded={sidebarOpen}>
              <NavIcon d={ICONS.panel} size={22} />
            </button>
            <span className="nav-brand"><Logo size={24} /></span>
            <button className="btn btn-primary" onClick={() => go('log')}>Log hours</button>
          </div>
        )}
        {refresh && (
          <div className="refresh-bar" role="alert">
            <span>Couldn't refresh. Your last save is safe if you saw Saved.</span>
            <button className="btn btn-secondary" onClick={refresh.onRetry} disabled={refresh.busy}>{refresh.busy ? 'Trying…' : 'Try again'}</button>
          </div>
        )}
        <main id="main" tabIndex={-1} className={`app-main${wide ? ' wide' : ''}`} aria-busy={busy}>
          {children}
        </main>
      </div>

      {viewport === 'phone' && <PhoneBar screen={screen} go={go} counts={counts} />}
    </div>
  );
}

/** Bottom bar for phones: Home, Goals, Log hours, Friends, More. */
function PhoneBar({ screen, go, counts }: { screen: Screen; go: Go; counts: FrameProps['counts'] }) {
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [screen]);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [more]);
  const moreCurrent = MORE.some(m => isCurrent(m.key, screen));
  const tab = (item: Item) => (
    <a key={item.key} href={hrefFor(item.key)} className="tab" aria-current={isCurrent(item.key, screen) ? 'page' : undefined}
      onClick={e => { e.preventDefault(); setMore(false); go(item.key); }}>
      <NavIcon d={item.icon} size={22} /><span>{item.label}</span>
      {item.key === 'friends' && <Count n={counts.friends} />}
    </a>
  );
  return (
    <>
      {more && <button className="sheet-backdrop" aria-label="Close the menu" onClick={() => setMore(false)} />}
      <nav className="tabbar" aria-label="Main">
        {more && (
          <div className="sheet" id="more-menu">
            {MORE.map(item => (
              <a key={item.key} href={hrefFor(item.key)} className="sheet-item" aria-current={isCurrent(item.key, screen) ? 'page' : undefined}
                onClick={e => { e.preventDefault(); setMore(false); go(item.key); }}>
                <NavIcon d={item.icon} /><span>{item.label}</span>
                {item.key === 'exp' && <Count n={counts.exp} />}
              </a>
            ))}
          </div>
        )}
        {tab(MAIN[0])}
        {tab(MAIN[1])}
        <button className="btn btn-primary tab-log" onClick={() => { setMore(false); go('log'); }}>Log hours</button>
        {tab(MAIN[3])}
        <button className={`tab${moreCurrent || more ? ' on' : ''}`} aria-expanded={more} aria-controls="more-menu" onClick={() => setMore(m => !m)}>
          <NavIcon d="M5 12h.01M12 12h.01M19 12h.01" size={22} width={3} /><span>More</span>
          <Count n={counts.exp} />
        </button>
      </nav>
    </>
  );
}

/** A failed first load keeps its full page; this is what the page looks like while it loads. */
export function LoadingSkeleton() {
  return (
    <div className="skeleton" role="status" aria-label="Loading your ledger">
      <span className="skel" style={{ width: '46%', height: 34 }} />
      <span className="skel" style={{ width: '28%', height: 18 }} />
      <span className="skel skel-card" />
      <div className="skel-row">
        <span className="skel" style={{ height: 76 }} />
        <span className="skel" style={{ height: 76 }} />
        <span className="skel" style={{ height: 76 }} />
      </div>
      <span className="skel" style={{ height: 56 }} />
      <span className="skel" style={{ height: 56 }} />
    </div>
  );
}
