// Sound (SPEC §9): a soft bell made from a few sine tones, copied from the reference files.
// It plays only from a press handler, never on its own, and only when Sound is on
// (Settings > Account, or the button on the Home scene). The choice is kept with usePref('sound').
import { usePref } from '../store';

export const SOUND_PREF = 'sound';
/** Each area's jar rings at its own pitch. */
export const JAR_PITCH = { vps: 1180, pd: 940, pf: 1480 } as const;
export const PITCH_SOUND_ON = 1180;
export const PITCH_LEVEL = 1320;

export const useSound = () => usePref<'on' | 'off'>(SOUND_PREF, 'on');

/** Read the saved choice at the moment of the press, so every screen agrees without sharing state. */
export function soundOn(): boolean {
  try { return localStorage.getItem('award-ledger:' + SOUND_PREF) !== 'off'; } catch { return true; }
}

let audio: AudioContext | null = null;

/** Ring the bell at this base pitch. Call it only from inside a press (click or key) handler. */
export function chime(base: number, force = false) {
  if (!force && !soundOn()) return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio = audio ?? new Ctx();
    void audio.resume();
    const ctx = audio;
    [0, .07, .15, .27].forEach((d, i) => [1, 2.76, 5.4].forEach((m, j) => {
      const t = ctx.currentTime + d, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = base * [1, 1.26, 1.5, 1.12][i] * m;
      g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(.05 * (1 - i * .2) / (j + 1), t + .004);
      g.gain.exponentialRampToValueAtTime(.0001, t + .6 / (j + 1));
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + .65);
    }));
  } catch { /* no sound available: carry on silently */ }
}
