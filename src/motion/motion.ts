// Motion helpers (SPEC §9). The timings are copied from the reference files (docs/redesign/reference).
// Every moving thing goes through move(), which does nothing when the device asks for less motion,
// so with reduced motion everything simply shows its end state at once.

export const OUT = 'cubic-bezier(.2,.8,.2,1)';
export const SPRING = 'cubic-bezier(.3,1.5,.5,1)';

/** True when the device asks for reduced motion. */
export const still = () => typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animate with the Web Animations API, unless motion is reduced or unsupported. Never blocks anything. */
export function move(el: Element | null | undefined, frames: Keyframe[], o: KeyframeAnimationOptions): Animation | null {
  if (!el || still() || typeof (el as HTMLElement).animate !== 'function') return null;
  return (el as HTMLElement).animate(frames, { easing: OUT, ...o });
}

/** A ring that spreads out from an element and fades. */
export const ring = (rgb: string, px: number): Keyframe[] => [
  { boxShadow: `0 0 0 0 rgba(${rgb},.85)` }, { boxShadow: `0 0 0 ${px}px rgba(${rgb},0)` },
];

/** Task done: the mark pops to 1.55× with a 22px ring, the button pops, the row flashes green. 760ms in all. */
export function pulseTask(row: Element | null) {
  if (!row) return;
  const dot = row.querySelector('[data-dot]'), cta = row.querySelector('[data-cta]');
  move(dot, [{ transform: 'scale(1)' }, { transform: 'scale(1.55)', offset: .3 }, { transform: 'scale(.88)', offset: .6 }, { transform: 'scale(1)' }], { duration: 560, easing: 'ease-out' });
  move(dot, ring('147,203,165', 22), { duration: 760 });
  move(cta, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: .3 }, { transform: 'scale(.97)', offset: .6 }, { transform: 'scale(1)' }], { duration: 560, easing: 'ease-out' });
  move(cta, ring('242,193,78', 22), { duration: 760 });
  const bg = getComputedStyle(row).backgroundColor;
  move(row, [{ backgroundColor: bg }, { backgroundColor: '#3B7F73', offset: .25 }, { backgroundColor: bg }], { duration: 760, easing: 'ease-out' });
  if (cta) move(row, [{ transform: 'scale(1)' }, { transform: 'scale(1.018)', offset: .3 }, { transform: 'scale(1)' }], { duration: 560, easing: 'ease-out' });
}

/** Jar pressed: the glass rocks, the lid rattles and the fireflies inside hop. */
export function shakeJar(g: Element | null) {
  if (!g) return;
  g.querySelectorAll('[data-shake]').forEach(x => move(x, [0, -7, 6, -4, 3, -1, 0].map(a => ({ transform: `rotate(${a}deg)` })), { duration: 620, easing: 'ease-out' }));
  move(g.querySelector('[data-lid]'), [0, -7, 0, -4, 0, -2, 0].map(y => ({ transform: `translateY(${y}px)` })), { duration: 520 });
  g.querySelectorAll('[data-hop]').forEach(x => {
    const a = Math.random() * 6.28;
    move(x, [{ transform: 'none' }, { transform: `translate(${(Math.cos(a) * 13).toFixed(1)}px,${(Math.sin(a) * 13).toFixed(1)}px)` },
      { transform: `translate(${(Math.sin(a) * 8).toFixed(1)}px,${(-Math.cos(a) * 8).toFixed(1)}px)` }, { transform: 'none' }], { duration: 900, easing: 'ease-in-out' });
  });
}

/** Bar firefly pressed: it glows and does trick n of three (a loop, a dash to the end of the bar and back, a dance). */
export function bugTrick(btn: Element | null, n: number, rest: number) {
  if (!btn) return;
  const b = btn.querySelector('[data-bug]'), glow = btn.querySelector('[data-glow]');
  const loop: Keyframe[] = Array.from({ length: 13 }, (_, i) => { const a = i / 12 * 6.283; return { transform: `translate(${(Math.sin(a) * 15).toFixed(1)}px,${((Math.cos(a) - 1) * 15).toFixed(1)}px) rotate(${-i * 30}deg)` }; });
  const dash: Keyframe[] = [{ transform: 'none' }, { transform: `translateX(${rest}px) rotate(4deg)`, offset: .42 }, { transform: `translateX(${rest}px) scaleX(-1)`, offset: .5 }, { transform: 'scaleX(-1)', offset: .92 }, { transform: 'none' }];
  const dance: Keyframe[] = [{ transform: 'none' }, { transform: 'translateY(-9px) scale(1.4) rotate(-16deg)' }, { transform: 'translateY(-9px) scale(1.4) rotate(16deg)' }, { transform: 'translateY(-9px) scale(1.4) rotate(-16deg)' }, { transform: 'none' }];
  const k = n % 3;
  move(b, [loop, dash, dance][k], { duration: [850, 1300, 800][k], easing: k ? 'ease-in-out' : 'linear' });
  move(glow, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(2.6)', opacity: 1 }, { transform: 'scale(1.8)', opacity: .8 }, { transform: 'scale(2.6)', opacity: 1 }, { transform: 'scale(1)', opacity: 1 }], { duration: 1100, easing: 'ease-in-out' });
  btn.querySelectorAll<SVGElement>('[data-sp]').forEach(x => {
    const [dx, dy] = (x.dataset.sp ?? '0 0').split(' ');
    move(x, [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px)`, opacity: 0 }], { duration: 700 });
  });
}
