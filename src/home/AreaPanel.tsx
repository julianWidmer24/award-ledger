// The numbers under one jar: "30 of 100 hours", "70 to go", the bar, the firefly caption,
// and one pace line that opens the details in place.
import { useId, useState } from 'react';
import type { JarModel } from '../homeModel';
import { bugTrick } from '../motion/motion';

export interface AreaPanelProps {
  jar: JarModel;
  /** False when there is no birthday, so no deadline and no pace to compare against. */
  hasDeadline: boolean;
  onSettings: () => void;
}

export function AreaPanel({ jar, hasDeadline, onSettings }: AreaPanelProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const pct = Math.max(0, Math.min(1, jar.pct)) * 100;
  const tone = jar.complete || jar.onPace ? 'ok' : 'behind';
  return (
    <div className="area-panel">
      <div className="area-name">{jar.name}</div>
      <div className="area-nums num">
        <span className="area-done">{jar.done}</span>
        <span className="area-of">of {jar.req} hours</span>
        <span className="area-note">{jar.note}</span>
      </div>
      <AreaBar name={jar.name} pct={pct} done={jar.done} req={jar.req} />
      <div className="area-caption num">{jar.caption}</div>

      {hasDeadline ? (
        <>
          <button type="button" className={`pace-line ${tone}`} aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen(o => !o)}>
            <span className="pace-dot" aria-hidden="true" />
            {jar.paceLabel}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
          </button>
          {open && (
            <dl id={detailsId} className="pace-details num reveal">
              <div><dt>Hours a week now</dt><dd>{jar.perWeekNow}</dd></div>
              {jar.perWeekNeeded !== null && !jar.complete && <div><dt>Hours a week needed</dt><dd>{jar.perWeekNeeded}</dd></div>}
              <div><dt>{jar.complete ? 'Finished' : 'Finish estimate'}</dt><dd>{jar.complete ? 'Yes' : jar.eta}</dd></div>
              <div><dt>Confirmed by a validator</dt><dd>{jar.confirmed} of {jar.done} hours</dd></div>
            </dl>
          )}
        </>
      ) : (
        <button type="button" className="pace-line link" onClick={onSettings}>Add your birthday in Settings to see your pace</button>
      )}
    </div>
  );
}

/** The bar with its firefly at the end. Also on a friend's profile, so both read the same way. */
export function AreaBar({ name, pct, done, req }: { name: string; /** 0…100 */ pct: number; done: string; req: string }) {
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div className="area-bar" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(p)} aria-valuetext={`${done} of ${req} hours`}>
      <span className="area-bar-fill" style={{ width: `${p.toFixed(1)}%` }} />
      {/* Pressed, the firefly glows and does one of three tricks (SPEC §9). */}
      <button type="button" className="area-bug" style={{ left: `${p.toFixed(1)}%` }} aria-label={`Play with the ${name.toLowerCase()} firefly`}
        onClick={e => { const lane = e.currentTarget.parentElement; bugTrick(e.currentTarget, tricks.n++, Math.max(24, (lane?.offsetWidth ?? 0) * (1 - p / 100) - 8)); }}>
        <Bug />
      </button>
    </div>
  );
}

/** The little firefly that sits at the end of the bar (Fireflies.dc.html). */
const SPARKS = ['26 0', '18 18', '0 26', '-18 18', '-26 0', '-18 -18', '0 -26', '18 -18'];
/** Which trick comes next; each press does the next one. */
const tricks = { n: 0 };

function Bug() {
  return (
    <svg aria-hidden="true" width="30" height="24" viewBox="0 0 40 32" style={{ display: 'block', overflow: 'visible' }}>
      <circle data-glow="" cx="9" cy="21" r="12" fill="#F2C14E" fillOpacity=".22" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
      {SPARKS.map(sp => <circle key={sp} data-sp={sp} cx="18" cy="18" r="1.8" fill="#F7D472" opacity="0" />)}
      <g data-bug="" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
      <path d="M20 15Q9 7 7 0Q21 1 25 13Z" fill="#DCEBDD" fillOpacity=".85" />
      <ellipse cx="11" cy="21" rx="8" ry="6.5" fill="#FBE7A0" />
      <path d="M12 21Q13 12 22 13Q31 14 31 21Q29 28 21 28Q13 28 12 21Z" fill="#4C9384" />
      <path d="M12 21Q18 23 31 20Q30 28 21 28Q13 28 12 21Z" fill="#04181D" fillOpacity=".18" />
      <path d="M32 12q0 -6 5 -7M29 12q-1 -5 2 -9" fill="none" stroke="#DCEBDD" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="31" cy="19" r="7.6" fill="#D98A5F" />
      <circle cx="31" cy="18" r="1.5" fill="#0C3036" />
      <circle cx="35.4" cy="18" r="1.5" fill="#0C3036" />
      </g>
    </svg>
  );
}
