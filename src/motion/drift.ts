// The forest fireflies (SPEC §9): they drift, and move away from the mouse or finger.
// One shared requestAnimationFrame loop moves every scene's fireflies with `transform`, never React state.
// The loop stops when the tab is hidden, when the scene is scrolled off screen, and with reduced motion.
// The physics are copied from the reference files.
import { useEffect, type RefObject } from 'react';
import { still } from './motion';

interface Fly { el: SVGElement; x: number; y: number; z: number; ph: number; ox: number; oy: number; vx: number; vy: number }
interface Scene { flies: Fly[]; pt: [number, number] | null; visible: boolean; radius: number; push: number }

const scenes = new Set<Scene>();
let raf = 0, last = 0;

function frame(now: number) {
  raf = 0;
  const dt = Math.min(.04, (now - (last || now)) / 1000), t = now / 1000;
  last = now;
  let any = false;
  for (const s of scenes) {
    if (!s.visible) continue;
    any = true;
    for (const f of s.flies) {
      const dx = (Math.sin(t * .5 + f.ph) * 17 + Math.sin(t * .23 + f.ph * 2) * 10) * f.z, dy = Math.cos(t * .42 + f.ph * 1.7) * 14 * f.z;
      let fx = 0, fy = 0;
      if (s.pt) {
        const ax = f.x + dx + f.ox - s.pt[0], ay = f.y + dy + f.oy - s.pt[1], d = Math.hypot(ax, ay) || 1;
        if (d < s.radius) { const k = (1 - d / s.radius) * s.push * 70; fx = ax / d * k; fy = ay / d * k; }
      }
      f.vx += (fx - f.ox * 30 - f.vx * 8) * dt; f.vy += (fy - f.oy * 30 - f.vy * 8) * dt;
      f.ox += f.vx * dt; f.oy += f.vy * dt;
      f.el.style.transform = `translate(${((dx + f.ox) / f.z).toFixed(1)}px,${((dy + f.oy) / f.z).toFixed(1)}px)`;
      f.el.style.opacity = (.78 + .22 * Math.sin(t * 1.1 + f.ph * 3)).toFixed(2);
    }
  }
  if (any) raf = requestAnimationFrame(frame); else last = 0;
}

/** Start the loop if something can be seen and motion is allowed; it stops by itself otherwise. */
function wake() {
  if (raf || document.hidden || still()) return;
  if ([...scenes].some(s => s.visible)) raf = requestAnimationFrame(frame);
}
function sleep() { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; }

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()));
}

/**
 * Make the `[data-f="x y z"]` fireflies inside `svg` drift. `view` maps the screen to the artwork:
 * [artwork width, artwork left, artwork top]. `area` is the element that listens for the pointer.
 */
export function useDrift(svg: RefObject<SVGSVGElement | null>, area: RefObject<HTMLElement | null>, view: [number, number, number], phone: boolean) {
  useEffect(() => {
    const root = svg.current, box = area.current;
    if (!root || !box) return;
    const flies: Fly[] = [...root.querySelectorAll<SVGElement>('[data-f]')].map((el, i) => {
      const [x, y, z] = (el.dataset.f ?? '0 0 1').split(' ').map(Number);
      return { el, x, y, z: z || 1, ph: i * 1.7, ox: 0, oy: 0, vx: 0, vy: 0 };
    });
    const scene: Scene = { flies, pt: null, visible: true, radius: phone ? 46 : 84, push: phone ? 30 : 58 };
    scenes.add(scene);

    const point = (e: PointerEvent) => {
      const r = root.getBoundingClientRect(), k = view[0] / (r.width || 1);
      scene.pt = [(e.clientX - r.left) * k + view[1], (e.clientY - r.top) * k + view[2]];
    };
    const unpoint = () => { scene.pt = null; };
    box.addEventListener('pointermove', point);
    box.addEventListener('pointerleave', unpoint);
    box.addEventListener('pointercancel', unpoint);

    // Off screen: stop. Back on screen: start again.
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver(([e]) => { scene.visible = e.isIntersecting; if (scene.visible) wake(); });
      io.observe(root);
    }
    // Reduced motion switched on while the page is open: put every firefly back where it was drawn.
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const onMq = () => {
      if (mq?.matches) { sleep(); flies.forEach(f => { f.el.style.transform = ''; f.el.style.opacity = ''; }); } else wake();
    };
    mq?.addEventListener?.('change', onMq);
    wake();

    return () => {
      scenes.delete(scene);
      if (!scenes.size) sleep();
      box.removeEventListener('pointermove', point);
      box.removeEventListener('pointerleave', unpoint);
      box.removeEventListener('pointercancel', unpoint);
      io?.disconnect();
      mq?.removeEventListener?.('change', onMq);
    };
  }, [svg, area, view[0], view[1], view[2], phone]);  // eslint-disable-line react-hooks/exhaustive-deps
}
