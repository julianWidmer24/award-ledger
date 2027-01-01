// @vitest-environment jsdom
// Phase 7 (SPEC §9): motion and sound. Animations go through move(), which does nothing with
// reduced motion; sound plays only after a press and only when Sound is on; the forest fireflies
// run in one loop that stops when the tab is hidden, the scene is off screen, or motion is reduced.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState, useSyncExternalStore } from 'react';
import { levelById } from '../../src/data';
import { timeline, type Snapshot } from '../../src/derive';
import { levelCard } from '../../src/homeModel';
import type { Entry } from '../../src/types';
import { completeSnapshot, incompleteSnapshot } from '../print/fixtures';

const h = vi.hoisted(() => ({
  snap: null as unknown as Snapshot,
  listeners: new Set<() => void>(),
  api: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
const setSnap = (s: Snapshot) => { h.snap = s; h.listeners.forEach(l => l()); };
vi.mock('../../src/store', async () => {
  const { useState: useS } = await import('react');
  return {
    useSnapshot: () => useSyncExternalStore(cb => { h.listeners.add(cb); return () => { h.listeners.delete(cb); }; }, () => h.snap),
    useStore: () => ({ api: h.api, session: { user: { id: 'u1', email: 'me@example.org' } }, social: { friends: [], requests: [], checkins: [] } }),
    usePref: (key: string, fallback: string) => {
      const [v, setV] = useS(() => localStorage.getItem('award-ledger:' + key) || fallback);
      return [v, (n: string) => { localStorage.setItem('award-ledger:' + key, n); setV(n); }];
    },
  };
});
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: {}, errorMessage: (e: unknown) => (e as Error)?.message ?? String(e) }));

import { move, pulseTask } from '../../src/motion/motion';
import { chime } from '../../src/motion/sound';
import { Dashboard } from '../../src/screens/Dashboard';

// ─── A pretend browser: reduced motion on or off, Web Animations, audio and the frame loop ──
let reduced = false;
const animate = vi.fn(() => ({ onfinish: null, cancel() {} }));
/** Called for every tone played (the app keeps one audio player for the whole page). */
const tones = vi.fn();
class FakeAudio {
  currentTime = 0; destination = {};
  resume() { return Promise.resolve(); }
  createOscillator() { return { frequency: { value: 0 }, connect() {}, start: () => tones(), stop() {} }; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
}
let frames: FrameRequestCallback[] = [];
let observers: ((on: boolean) => void)[] = [];

beforeEach(() => {
  reduced = false;
  localStorage.clear();
  animate.mockClear(); tones.mockClear();
  frames = []; observers = [];
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') ? reduced : false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  (Element.prototype as unknown as { animate: unknown }).animate = animate;
  (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudio;
  window.requestAnimationFrame = (cb => { frames.push(cb); return frames.length; }) as never;
  window.cancelAnimationFrame = (() => { frames = []; }) as never;
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    cb: (e: { isIntersecting: boolean }[]) => void;
    constructor(cb: (e: { isIntersecting: boolean }[]) => void) { this.cb = cb; observers.push(on => cb([{ isIntersecting: on }])); }
    observe() {} disconnect() {}
  };
  Element.prototype.scrollIntoView = () => {};
  setSnap(incompleteSnapshot());
});
afterEach(cleanup);
/** Run the frames waiting now (one tick of the loop). */
const tick = () => { const now = frames; frames = []; now.forEach(f => f(performance.now() + 16)); };

describe('move', () => {
  it('animates normally, and does nothing at all with reduced motion', () => {
    const el = document.createElement('div');
    expect(move(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 })).not.toBeNull();
    reduced = true;
    expect(move(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 })).toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('task done uses the reference timing: the mark pops to 1.55 with a 22px ring, 760ms in all', () => {
    const row = document.createElement('li');
    row.innerHTML = '<span data-dot></span>';
    pulseTask(row);
    const calls = animate.mock.calls as unknown as [Keyframe[], KeyframeAnimationOptions][];
    expect(calls.some(([f, o]) => f.some(k => k.transform === 'scale(1.55)') && o.duration === 560)).toBe(true);
    expect(calls.some(([f, o]) => String(f[1].boxShadow).includes('22px') && o.duration === 760)).toBe(true);
    expect(calls.some(([f, o]) => f.some(k => k.backgroundColor === '#3B7F73') && o.duration === 760)).toBe(true);
  });
});

describe('sound', () => {
  it('plays when Sound is on and stays silent when it is off', () => {
    chime(1180);
    expect(tones).toHaveBeenCalledTimes(12);   // four notes, each with three overtones
    localStorage.setItem('award-ledger:sound', 'off');
    tones.mockClear();
    chime(1180);
    expect(tones).not.toHaveBeenCalled();
  });
});

describe('Home scene', () => {
  const home = () => render(<Dashboard go={() => {}} log={null} onCloseLog={() => {}} />);

  it('the Sound button switches sound off and on, remembers it, and rings only when turned on', () => {
    window.innerWidth = 1360;
    home();
    const btn = screen.getByRole('button', { name: 'Sound' });
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('award-ledger:sound')).toBe('off');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('award-ledger:sound')).toBe('on');
  });

  it('pressing a jar shakes it and rings it, but stays quiet with Sound off', () => {
    home();
    const jar = screen.getByRole('button', { name: 'Shake the public service jar' });
    fireEvent.click(jar);
    expect(animate).toHaveBeenCalled();
    expect(tones).toHaveBeenCalled();
    localStorage.setItem('award-ledger:sound', 'off');
    tones.mockClear();
    fireEvent.click(jar);
    expect(tones).not.toHaveBeenCalled();
  });

  it('the bar firefly does a trick when pressed, and nothing moves with reduced motion', () => {
    home();
    fireEvent.click(screen.getAllByRole('button', { name: /^Play with the .* firefly$/ })[0]);
    expect(animate).toHaveBeenCalled();
    cleanup(); animate.mockClear(); reduced = true;
    home();
    fireEvent.click(screen.getAllByRole('button', { name: /^Play with the .* firefly$/ })[0]);
    expect(animate).not.toHaveBeenCalled();
  });

  it('the forest fireflies drift in one loop, which stops off screen and when the tab is hidden', () => {
    home();
    const fly = document.querySelector<SVGElement>('[data-f]')!;
    expect(frames.length).toBe(1);                       // one loop for the whole scene
    tick();
    expect(fly.style.transform).toMatch(/^translate\(/);  // moved with transform, not React state
    observers.forEach(o => o(false));                     // scrolled off screen
    tick();
    expect(frames.length).toBe(0);
    observers.forEach(o => o(true));                      // back on screen
    expect(frames.length).toBe(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(frames.length).toBe(0);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(frames.length).toBe(1);
  });

  it('with reduced motion the fireflies never start', () => {
    reduced = true;
    home();
    expect(frames.length).toBe(0);
    expect(document.querySelector<SVGElement>('[data-f]')!.style.transform).toBe('');
  });
});

describe('A save that completes the level', () => {
  it('opens the level card with a chime', async () => {
    // A finished account, two hours short in public service.
    const snap = completeSnapshot();
    const target = levelById(snap.profile.target_level), t = timeline(snap.profile);
    expect(levelCard(snap, target, t).earned).toBe(true);
    // Take off just enough public service hours to leave it exactly 2 h short of the minimum.
    const vpsIds = new Set(snap.activities.filter(a => a.area === 'vps').map(a => a.id));
    const vpsEntries = snap.entries.filter(e => vpsIds.has(e.activity_id));
    const merged = { ...vpsEntries[0], hours: target.vps - 2 };   // the same activity, date and status, as one entry
    const short = { ...snap, entries: [merged, ...snap.entries.filter(e => !vpsIds.has(e.activity_id))] };
    expect(levelCard(short, target, t).earned).toBe(false);
    setSnap(short);
    let n = 0;
    h.api.addEntry = vi.fn(async (e: Partial<Entry>) => {
      const id = 'new' + ++n;
      setSnap({ ...h.snap, entries: [{ id, user_id: 'u1', status: 'logged', approval_item_id: null, description: null, created_at: new Date().toISOString(), ...e } as Entry, ...h.snap.entries] });
      return id;
    });
    function Home() {
      const [log, setLog] = useState<{ area?: 'vps' } | null>(null);
      return <><button onClick={() => setLog({ area: 'vps' })}>Open log</button><Dashboard go={() => {}} log={log} onCloseLog={() => setLog(null)} /></>;
    }
    reduced = true;   // no waiting: the card opens at once
    render(<Home />);
    expect(screen.queryByRole('region', { name: /every requirement/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open log' }));
    const panel = within(screen.getByRole('dialog', { hidden: true }));
    fireEvent.click(panel.getByRole('button', { name: '2 h' }));
    const what = panel.queryByLabelText(/What did you do/);
    if (what) fireEvent.change(what, { target: { value: 'Last shift.' } });
    fireEvent.click(panel.getByRole('button', { name: /^Save 2 h/ }));
    await waitFor(() => expect(screen.getByRole('region', { name: /every requirement/ })).toBeTruthy());
    expect(tones).toHaveBeenCalled();
  });
});

describe('the old staggered rise', () => {
  it('is gone from every screen', () => {
    const css = readFileSync(resolve(process.cwd(), '../src/styles/motion.css'), 'utf8');
    expect(css).not.toMatch(/\.screen\s*>\s*\*\s*\{[^}]*animation/);
    expect(css).not.toMatch(/nth-child\(\d\)\s*\{\s*animation-delay/);
  });
});
