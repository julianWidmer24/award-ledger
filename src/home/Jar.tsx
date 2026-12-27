// One firefly jar. Plain values in, a still picture out (motion comes in phase 7).
import { useId } from 'react';
import type { AreaKey } from '../data';
import { JAR_ART } from './art';

/** How tall the glass is for each area, in the artwork's units; the fill line moves this far. */
const GLASS_HEIGHT: Record<AreaKey, number> = { vps: 148.8, pd: 114.1, pf: 126.5 };

/** SVG ids must be plain letters and digits; React's ids carry punctuation. */
export function useSvgId(prefix: string) {
  return prefix + useId().replace(/[^a-zA-Z0-9]/g, '');
}

/** The jar drawn around (0, 0), for placing inside a larger SVG. */
export function JarArt({ area, pct, glow }: { area: AreaKey; pct: number; glow: number[] }) {
  const uid = useSvgId('jar');
  const Art = JAR_ART[area];
  const lift = `translateY(${((1 - Math.max(0, Math.min(1, pct))) * GLASS_HEIGHT[area]).toFixed(1)}px)`;
  return <Art uid={uid} lift={lift} lit={glow} />;
}

/** A jar on its own, as in the phone rows. Decorative: the numbers beside it say the same. */
export function JarIcon({ area, pct, glow, width = 52 }: { area: AreaKey; pct: number; glow: number[]; width?: number }) {
  return (
    <svg className="jar-icon" aria-hidden="true" width={width} height={Math.round(width * 172 / 108)} viewBox="-54 -98 108 172" style={{ overflow: 'visible' }}>
      <JarArt area={area} pct={pct} glow={glow} />
    </svg>
  );
}
