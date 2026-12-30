// The top of Home: headline, pill, the forest with the cabin and level icon, and the three jars.
// Takes plain values only, so any state can be shown with made-up numbers.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AreaKey, LevelId } from '../data';
import { HOME_AREA_NAME, type JarModel, type LevelCard as LevelCardModel } from '../homeModel';
import { OUT, SPRING, move, shakeJar } from '../motion/motion';
import { useDrift } from '../motion/drift';
import { JAR_PITCH, PITCH_LEVEL, PITCH_SOUND_ON, chime, useSound } from '../motion/sound';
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
  /** Changes when a save has just completed the target level: the level card opens with a chime. */
  celebrate?: number;
}

/** Where each jar sits in the web picture, as a share of its width and height, for its invisible button. */
const WEB_JAR_X: Record<AreaKey, number> = { vps: 16.67, pd: 50, pf: 83.33 };

export function Scene(p: SceneProps) {
  const [cardOpen, setCardOpen] = useState(false);
  const iconRef = useRef<HTMLButtonElement>(null);
  const phone = p.layout === 'phone';
  const section = useRef<HTMLElement>(null);
  // The level card grows out of the icon above the cabin and shrinks back into it.
  const iconAt = useRef<DOMRect | null>(null);    // where the icon was when the card opened
  const shape = useRef({ from: '', to: '' });     // the card's clip at its smallest and largest
  const closing = useRef(false);
  const cardEl = () => section.current?.querySelector<HTMLElement>(phone ? '.scene-card-open' : '.level-card') ?? null;
  const openCard = () => { iconAt.current = iconRef.current?.getBoundingClientRect() ?? null; closing.current = false; setCardOpen(true); };
  const closeCard = () => {
    if (closing.current) return;
    let over = false;
    const done = () => { if (over) return; over = true; closing.current = false; setCardOpen(false); requestAnimationFrame(() => iconRef.current?.focus()); };
    const el = cardEl();
    const a = move(el, [{ clipPath: shape.current.to }, { clipPath: shape.current.from }], { duration: 300, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' });
    if (!a) return done();
    closing.current = true;
    move(el?.querySelector('.level-card-body'), [{ opacity: 1 }, { opacity: 0, transform: 'translateY(6px)' }], { duration: 160, fill: 'forwards' });
    a.onfinish = done;
    a.oncancel = done;
    setTimeout(done, 360);   // closes even if the browser holds the animation back
  };
  useLayoutEffect(() => {
    const el = cardEl();
    if (!cardOpen) {
      // Back in the forest: on phone the picture comes back, so let it fade in rather than jump.
      if (phone && shape.current.from) move(pic.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
      return;
    }
    if (!el) return;
    const box = el.getBoundingClientRect(), icon = iconAt.current;
    const x = icon ? icon.left + icon.width / 2 - box.left : box.width / 2;
    const y = icon ? icon.top + icon.height / 2 - box.top : box.height * .3;
    const r = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
    const start = icon ? Math.min(icon.width, icon.height) / 2 : 0;
    shape.current = { from: `circle(${start}px at ${x}px ${y}px)`, to: `circle(${r}px at ${x}px ${y}px)` };
    move(el, [{ clipPath: shape.current.from }, { clipPath: shape.current.to }], { duration: 420 });
    move(el.querySelector('.level-card > :first-child'), [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: SPRING, delay: 60, fill: 'backwards' });
    move(el.querySelector('.level-card-body'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 140, fill: 'backwards' });
  }, [cardOpen]);  // eslint-disable-line react-hooks/exhaustive-deps
  const svg = useRef<SVGSVGElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  const areas = useRef<Partial<Record<AreaKey, HTMLDivElement | null>>>({});
  const [sound, setSound] = useSound();
  useDrift(svg, pic, phone ? [390, 0, 142] : [1080, 0, 78], phone);   // [artwork width, left, top] of each viewBox

  // Jar pressed: it shakes and rings at its own pitch.
  const jingle = (area: AreaKey, el: Element | null) => { shakeJar(el); chime(JAR_PITCH[area]); };
  const flipSound = () => { if (sound === 'off') chime(PITCH_SOUND_ON, true); setSound(sound === 'on' ? 'off' : 'on'); };

  // Hours saved: the area grows to 1.05 with a green ring and its number grows (850ms, as in the reference).
  useEffect(() => {
    if (!p.pulse) return;
    const el = areas.current[p.pulse.area];
    if (!el) return;
    const o = { duration: 850, delay: 160, easing: OUT, fill: 'backwards' as const };
    move(el, [
      { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(147,203,165,0)' },
      { transform: 'scale(1.05)', boxShadow: '0 0 0 9px rgba(147,203,165,.3)', offset: .22 },
      { transform: 'scale(1)', boxShadow: '0 0 0 24px rgba(147,203,165,0)' },
    ], o);
    move(el.querySelector('.area-done'), [{ transform: 'none' }, { transform: 'scale(1.16) translateY(-2px)', color: '#B9F0C9', offset: .25 }, { transform: 'none' }], { ...o, easing: SPRING });
  }, [p.pulse?.n]);  // eslint-disable-line react-hooks/exhaustive-deps

  // A save that completes the level: the card opens out of the icon and the bell rings.
  useEffect(() => {
    if (!p.celebrate) return;
    openCard();
    chime(PITCH_LEVEL);
  }, [p.celebrate]);

  const levelButton = (
    <button ref={iconRef} type="button" className="scene-level-btn" aria-expanded={cardOpen}
      aria-label={`See what is left for the ${p.levelName}`} onClick={openCard} />
  );
  const card = <LevelCard level={p.level} card={p.card} onClose={closeCard} compact={phone} />;
  const head = (
    <div className="scene-head">
      <h1 className="num">{p.headline}</h1>
      <span className="scene-pill">{p.pill}</span>
    </div>
  );

  return (
    <section ref={section} className={`home-scene ${p.layout}`} aria-label="Progress by program area">
      {phone && cardOpen ? <div className="scene-card-open">{head}{card}</div> : (
        <div ref={pic} className="scene-pic">
          <svg ref={svg} role="img" aria-label={p.label} viewBox={phone ? '0 142 390 246' : '0 78 1080 520'} className="scene-svg">
            {phone ? <><PhoneForest /><PhoneLooseFireflies /></> : <><WebForest /><WebLooseFireflies /></>}
            <g transform={phone ? PHONE_LEVEL_AT : WEB_LEVEL_AT}>
              <circle r="74" fill="#F6D98B" fillOpacity=".1" />
              <circle r="60" fill="#F6D98B" fillOpacity=".12" />
              <g transform="scale(.86)"><LevelIconArt level={p.level} /></g>
            </g>
            {!phone && p.jars.map(j => {
              const Stump = WEB_STUMPS[j.key];
              const saved = p.pulse?.area === j.key;
              // Keyed by the save, so the lid lifts and a firefly flies in again on every save to this jar.
              return <g key={j.key}><Stump /><g key={saved ? p.pulse!.n : 0} data-jar={j.key} className={saved ? 'jar-saved' : undefined} transform={WEB_JAR_AT[j.key]}><JarArt area={j.key} pct={j.pct} glow={j.glow} /></g></g>;
            })}
          </svg>
          {head}
          {levelButton}
          {!phone && p.jars.map(j => (
            <button key={j.key} type="button" className="scene-jar-btn" style={{ left: `${WEB_JAR_X[j.key]}%` }}
              aria-label={`Shake the ${HOME_AREA_NAME[j.key].toLowerCase()} jar`}
              onClick={() => jingle(j.key, svg.current?.querySelector(`[data-jar="${j.key}"]`) ?? null)} />
          ))}
          <button type="button" className="scene-sound" aria-pressed={sound === 'on'} aria-label="Sound" onClick={flipSound}>
            <SoundIcon key={sound} on={sound === 'on'} />
          </button>
          {!phone && cardOpen && card}
        </div>
      )}

      <div className="scene-areas">
        {p.jars.map(j => (
          <div key={j.key} ref={el => { areas.current[j.key] = el; }} className={`scene-area${p.pulse?.area === j.key ? ' just-saved' : ''}`}>
            {p.pulse?.area === j.key && <span key={p.pulse.n} className="area-pulse" aria-hidden="true" />}
            {phone && (
              <button key={p.pulse?.area === j.key ? p.pulse.n : 0} type="button" className={`jar-btn${p.pulse?.area === j.key ? ' jar-saved' : ''}`}
                aria-label={`Shake the ${HOME_AREA_NAME[j.key].toLowerCase()} jar`} onClick={e => jingle(j.key, e.currentTarget)}>
                <JarIcon area={j.key} pct={j.pct} glow={j.glow} />
              </button>
            )}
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

/** Speaker with waves when sound is on, crossed out when off. Keyed by the state, so it crossfades with a blur. */
function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg className="icon-swap" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" fillOpacity=".2" />
      {on ? <><path d="M15.5 9a4 4 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></> : <path d="m16 9.5 5 5m0-5-5 5" />}
    </svg>
  );
}
