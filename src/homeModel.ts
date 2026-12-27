// What the Home screen shows: the headline, one jar per area, the level card.
// Built only from what derive.ts already works out (areaProgress, ladder, gate), so the
// numbers always match the rest of the app. Pure: no React, no network, so tests/home can check it.
import { AREAS, type AreaKey, type Level } from './data';
import { areaProgress, expeditionCredit, expeditionMeets, gate, hoursByArea, ladder, type Snapshot, type Timeline } from './derive';

/** Area names as Home writes them (sentence case, short). */
export const HOME_AREA_NAME: Record<AreaKey, string> = { vps: 'Public service', pd: 'Personal development', pf: 'Physical fitness' };

/** Tiny float slack, so 29.999999 counts as 30 when rounding down or filling a jar. */
const EPS = 1e-9;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** At most one decimal place, no trailing ".0": 30, 12.5, 1.5. */
export const fmtHours = (n: number) => String(round1(n) + 0);  // "+ 0" turns -0 into 0
const hoursWord = (n: number) => (round1(n) === 1 ? 'hour' : 'hours');

// ─── Headline ────────────────────────────────────────────────────────────────
export interface Headline { text: string; hoursIn: number; toGo: number; total: number; allHoursDone: boolean }

/**
 * "60 hours in, 140 to go". Hours in is the total rounded down and hours to go is the sum of
 * what remains rounded up, so neither ever claims more than is true. With nothing left:
 * "All 200 hours done" (the hours only; the level card says if anything else is missing).
 */
export function headline(done: Record<AreaKey, number>, target: Level): Headline {
  const total = AREAS.reduce((n, a) => n + target[a.key], 0);
  const sumDone = AREAS.reduce((n, a) => n + done[a.key], 0);
  const sumLeft = AREAS.reduce((n, a) => n + Math.max(0, target[a.key] - done[a.key]), 0);
  const hoursIn = Math.floor(sumDone + EPS);
  const toGo = Math.ceil(sumLeft - EPS);
  if (toGo <= 0) return { text: `All ${total} hours done`, hoursIn, toGo: 0, total, allHoursDone: true };
  return { text: `${hoursIn} ${hoursIn === 1 ? 'hour' : 'hours'} in, ${toGo} to go`, hoursIn, toGo, total, allHoursDone: false };
}

// ─── Fireflies ───────────────────────────────────────────────────────────────
export const FIREFLIES = 10;

/** One firefly is a tenth of what the chosen level asks for in that area (Gold Medal service: 40 h). */
export const hoursPerFirefly = (req: number) => req / FIREFLIES;

/** How many of the ten fireflies are fully lit: one per whole tenth. */
export const litFireflies = (pct: number) => Math.max(0, Math.min(FIREFLIES, Math.floor(pct * FIREFLIES + EPS)));

/**
 * Opacity of each firefly, bottom first: whole tenths are fully lit, the one being earned glows
 * faintly in proportion (as in the JarFill design), the rest are dark.
 */
export function fireflyGlow(pct: number): number[] {
  return Array.from({ length: FIREFLIES }, (_, n) => {
    const p = Math.max(0, Math.min(1, pct * FIREFLIES - n));
    return p > 0.999 ? 1 : p > 0 ? Math.round((0.2 + 0.5 * p) * 100) / 100 : 0;
  });
}

export const fireflyCaption = (pct: number, req: number) => {
  const per = hoursPerFirefly(req);
  return `${litFireflies(pct)} of ${FIREFLIES} fireflies, ${fmtHours(per)} ${hoursWord(per)} each`;
};

// ─── One jar ─────────────────────────────────────────────────────────────────
export interface JarModel {
  key: AreaKey;
  name: string;
  /** Hours logged and required, already formatted ("30", "12.5"). */
  done: string; req: string;
  /** "70 to go" or "All done". */
  note: string;
  complete: boolean;
  /** 0…1, how full the jar is. */
  pct: number;
  lit: number;
  glow: number[];
  caption: string;
  /** "On pace", "Behind pace" or "Complete" (from areaProgress). */
  paceLabel: string;
  onPace: boolean;
  /** Hours a week over the last weeks, and needed to finish by the deadline. */
  perWeekNow: string;
  perWeekNeeded: string | null;
  /** "Mar 2027", "Complete" or "Never at 0 h/wk". */
  eta: string;
  /** Hours whose validator has signed off. */
  confirmed: string;
  /** For screen readers: the whole jar in one sentence. */
  label: string;
}

export function jars(s: Snapshot, target: Level, t: Timeline): JarModel[] {
  const confirmed = hoursByArea(s, e => e.status === 'validated');
  return areaProgress(s, target, t).map(a => {
    const name = HOME_AREA_NAME[a.key];
    const complete = a.remaining === 0;
    const note = complete ? 'All done' : `${fmtHours(a.remaining)} to go`;
    return {
      key: a.key, name, done: fmtHours(a.done), req: fmtHours(a.req), note, complete,
      pct: a.pct, lit: litFireflies(a.pct), glow: fireflyGlow(a.pct), caption: fireflyCaption(a.pct, a.req),
      paceLabel: a.paceLabel, onPace: a.onPace,
      perWeekNow: fmtHours(a.pace), perWeekNeeded: t.deadline ? fmtHours(a.need) : null,
      eta: a.eta, confirmed: fmtHours(confirmed[a.key]),
      label: `${name}: ${fmtHours(a.done)} of ${fmtHours(a.req)} hours, ${complete ? 'all done' : note}.`,
    };
  });
}

// ─── Level card ──────────────────────────────────────────────────────────────
export interface LevelCard {
  title: string;
  /** True only when ladder() says the level is earned: hours, expedition and time all met. */
  earned: boolean;
  /** "70 public service, 38 personal development and 32 physical fitness" or null when every hour is in. */
  hoursLeft: string | null;
  /** What the expedition must be, and whether it is done. */
  expedition: { needed: string; met: boolean };
  /** From gate(): when the level can be awarded at the earliest. */
  gateText: string;
  gateOpen: boolean;
}

const list = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

export function levelCard(s: Snapshot, target: Level, t: Timeline): LevelCard {
  const step = ladder(s, t).find(l => l.id === target.id);
  const earned = !!step?.earned;
  const left = areaProgress(s, target, t).filter(a => a.remaining > 0)
    .map(a => `${fmtHours(a.remaining)} ${HOME_AREA_NAME[a.key].toLowerCase()}`);
  const g = gate(target, t);
  return {
    title: earned ? `You earned the ${target.name}` : target.name,
    earned,
    hoursLeft: left.length ? list(left) : null,
    expedition: { needed: target.expText, met: expeditionMeets(target, expeditionCredit(s)) },
    gateText: g.text,
    gateOpen: t.monthsElapsed >= target.months,
  };
}

/** The pill under the headline. Celebrates only what ladder() says is earned. */
export const pillText = (target: Level, earned: boolean) => earned ? `You earned the ${target.name}` : `Working toward the ${target.name}`;

/** One sentence describing the whole scene, for screen readers. */
export const sceneLabel = (js: JarModel[]) =>
  'A cabin in the forest with three jars of fireflies. ' + js.map(j => `${j.name} ${j.done} of ${j.req} hours`).join(', ') + '.';
