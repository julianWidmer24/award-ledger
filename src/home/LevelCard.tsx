// What the level icon above the cabin opens: what is left for the chosen level.
import { useEffect, useRef } from 'react';
import type { LevelId } from '../data';
import type { LevelCard as LevelCardModel } from '../homeModel';
import { LevelIcon } from './LevelIcon';

export function LevelCard({ level, card, onClose, compact }: { level: LevelId; card: LevelCardModel; onClose: () => void; compact?: boolean }) {
  const headRef = useRef<HTMLHeadingElement>(null);
  // Move focus into the card so screen readers read it, and let Escape close it.
  useEffect(() => { headRef.current?.focus(); }, []);
  return (
    <div className={`level-card${compact ? ' compact' : ''}`} role="region" aria-labelledby="level-card-title"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <LevelIcon level={level} size={compact ? 64 : 96} />
      <div className="level-card-body">
        <h2 id="level-card-title" ref={headRef} tabIndex={-1}>{card.title}</h2>
        <ul className="level-card-list num">
          <li>{card.hoursLeft ? <>Hours to go: {card.hoursLeft}.</> : 'You have all the hours for this level.'}</li>
          <li>Expedition: {card.expedition.needed}, {card.expedition.met ? 'done' : 'still to do'}.</li>
          <li>{card.gateText}</li>
        </ul>
        <button type="button" className="btn btn-secondary level-card-back" onClick={onClose}>Back to the forest</button>
      </div>
    </div>
  );
}
