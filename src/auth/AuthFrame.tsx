// The frame for sign in, sign up, forgot and reset password (SPEC §8): the still forest beside the
// form on web, and a short strip of it above the form on phone. Still pictures only, no fireflies
// moving, and hidden from screen readers because the words beside it say everything.
import type { ReactNode } from 'react';
import type { AreaKey } from '../data';
import { PhoneForest, WEB_JAR_AT, WEB_STUMPS, WebForest } from '../home/art';
import { JarArt } from '../home/Jar';
import { fireflyGlow } from '../homeModel';
import { Logo } from '../components/ui';

/** How full each jar is in the picture: a made-up, partly done record. */
const STILL: [AreaKey, number][] = [['vps', 0.45], ['pd', 0.7], ['pf', 0.3]];

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-frame">
      <div className="auth-art" aria-hidden="true">
        <svg className="auth-art-web" viewBox="0 78 1080 520" preserveAspectRatio="xMidYMax slice">
          <WebForest />
          {STILL.map(([area, pct]) => {
            const Stump = WEB_STUMPS[area];
            return <g key={area}><Stump /><g transform={WEB_JAR_AT[area]}><JarArt area={area} pct={pct} glow={fireflyGlow(pct)} /></g></g>;
          })}
        </svg>
        <svg className="auth-art-phone" viewBox="0 160 390 108" preserveAspectRatio="xMidYMax slice"><PhoneForest /></svg>
      </div>
      <div className="auth-side">
        <div className="auth-brand"><Logo size={30} /></div>
        {children}
      </div>
    </div>
  );
}
