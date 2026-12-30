// This week, Entries and Levels under the scene. Tabs in the ARIA pattern: arrow keys,
// Home and End move between them, and only the chosen one is in the Tab order.
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export type HomeTab = 'week' | 'entries' | 'levels';
const TABS: [HomeTab, string][] = [['week', 'This week'], ['entries', 'Entries'], ['levels', 'Levels']];

export function HomeTabs({ tab, onTab, notice, children }: { tab: HomeTab; onTab: (t: HomeTab) => void; /** Shown under the tab bar whatever the tab (Saved…). */ notice?: ReactNode; children: ReactNode }) {
  const id = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex(([k]) => k === tab);
    const to = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    onTab(TABS[to][0]);
    refs.current[TABS[to][0]]?.focus();
  };
  return (
    <section className="home-tabs" aria-label="Your week, entries and levels">
      <div role="tablist" className="tab-list" onKeyDown={onKey}>
        {TABS.map(([k, label]) => (
          <button key={k} ref={el => { refs.current[k] = el; }} type="button" role="tab" id={`${id}-${k}`} aria-controls={`${id}-panel`}
            aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} className="tab-btn" onClick={() => onTab(k)}>{label}</button>
        ))}
      </div>
      {notice}
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="tab-panel">{children}</div>
    </section>
  );
}
