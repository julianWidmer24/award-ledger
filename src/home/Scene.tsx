// The top of Home: headline, pill, the forest with the cabin and level icon, and the three jars.
// Takes plain values only, so any state can be shown with made-up numbers.
import { useRef, useState } from 'react';
import type { AreaKey, LevelId } from '../data';
import type { JarModel, LevelCard as LevelCardModel } from '../homeModel';
import { PHONE_LEVEL_AT, PhoneForest, PhoneLooseFireflies, WEB_JAR_AT, WEB_LEVEL_AT, WEB_STUMPS, WebForest, WebLooseFireflies } from './art';
import { AreaPanel } from './AreaPanel';
import { JarArt, JarIcon } from './Jar';
import { LevelCard } from './LevelCard';
import { LevelIconArt } from './LevelIcon';

export interface SceneProps {
  layout: 'web' | 'phone';
  headline: string;
  pill: string;
  level: LevelId;
  levelName: string;
  jars: JarModel[];
  card: LevelCardModel;
  label: string;
  hasDeadline: boolean;
  /** No hours logged at all yet. */
  empty: boolean;
  onSettings: () => void;
  onLog: () => void;
  /** The area just logged to, which glows once; `n` changes with every save so the same area can glow again. */
  pulse?: { area: AreaKey; n: number } | null;
}

export function Scene(p: SceneProps) {
  const [cardOpen, setCardOpen] = useState(false);
  const iconRef = useRef<HTMLButtonElement>(null);
  const closeCard = () => { setCardOpen(false); requestAnimationFrame(() => iconRef.current?.focus()); };
  const phone = p.layout === 'phone';

  const levelButton = (
    <button ref={iconRef} type="button" className="scene-level-btn" aria-expanded={cardOpen}
      aria-label={`See what is left for the ${p.levelName}`} onClick={() => setCardOpen(true)} />
  );
  const card = <LevelCard level={p.level} card={p.card} onClose={closeCard} compact={phone} />;
  const head = (
    <div className="scene-head">
      <h1 className="num">{p.headline}</h1>
      <span className="scene-pill">{p.pill}</span>
    </div>
  );

  return (
    <section className={`home-scene ${p.layout}`} aria-label="Progress by program area">
      {phone && cardOpen ? <div className="scene-card-open">{head}{card}</div> : (
        <div className="scene-pic">
          <svg role="img" aria-label={p.label} viewBox={phone ? '0 142 390 246' : '0 78 1080 520'} className="scene-svg">
            {phone ? <><PhoneForest /><PhoneLooseFireflies /></> : <><WebForest /><WebLooseFireflies /></>}
            <g transform={phone ? PHONE_LEVEL_AT : WEB_LEVEL_AT}>
              <circle r="74" fill="#F6D98B" fillOpacity=".1" />
              <circle r="60" fill="#F6D98B" fillOpacity=".12" />
              <g transform="scale(.86)"><LevelIconArt level={p.level} /></g>
            </g>
            {!phone && p.jars.map(j => {
              const Stump = WEB_STUMPS[j.key];
              return <g key={j.key}><Stump /><g transform={WEB_JAR_AT[j.key]}><JarArt area={j.key} pct={j.pct} glow={j.glow} /></g></g>;
            })}
          </svg>
          {head}
          {levelButton}
          {!phone && cardOpen && card}
        </div>
      )}

      <div className="scene-areas">
        {p.jars.map(j => (
          <div key={j.key} className={`scene-area${p.pulse?.area === j.key ? ' just-saved' : ''}`}>
            {p.pulse?.area === j.key && <span key={p.pulse.n} className="area-pulse" aria-hidden="true" />}
            {phone && <JarIcon area={j.key} pct={j.pct} glow={j.glow} />}
            <AreaPanel jar={j} hasDeadline={p.hasDeadline} onSettings={p.onSettings} />
          </div>
        ))}
      </div>
      {p.empty && (
        <p className="scene-empty">No hours yet. <button type="button" className="link-btn" onClick={p.onLog}>Log your first hours</button></p>
      )}
    </section>
  );
}
