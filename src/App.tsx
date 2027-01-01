import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AreaKey, Screen } from './data';
import { isConfigured } from './lib/supabase';
import { leaveGuarded, whenLeaveOk } from './lib/leaveGuard';
import { ConfirmHost } from './components/ConfirmDialog';
import { StoreProvider, useStore } from './store';
import { Frame, LoadingSkeleton } from './frame/Frame';
import { AuthScreen } from './auth/AuthScreen';
import { ResetPassword } from './auth/ResetPassword';
import { Onboarding } from './onboarding/Onboarding';
import { Setup } from './screens/Setup';
import { Dashboard } from './screens/Dashboard';
import { Goals } from './screens/Goals';
import { isGoalArea } from './homeModel';
import { Expedition } from './screens/Expedition';
import { Friends } from './screens/Friends';
import { RecordBook } from './screens/RecordBook';
import { Settings, isSettingsPart } from './screens/Settings';
import { Resources } from './screens/Resources';
import { FriendProfileScreen } from './screens/FriendProfile';
import { ApprovePage } from './screens/Approve';

/** Every screen a URL can name. The addresses never change: emails already sent link to them. */
const SCREENS: Screen[] = ['dash', 'log', 'goals', 'exp', 'friends', 'friend', 'book', 'resources', 'settings'];
/** Screens that may use the wider 1160px column. */
const WIDE: Screen[] = ['friends', 'friend', 'book'];

interface Route { screen: Screen; param?: string }

const hashFor = (s: Screen, param?: string) => (s === 'dash' ? '' : `/${s}${param ? '/' + param : ''}`);
const sameRoute = (a: Route, b: Route) => a.screen === b.screen && (a.param ?? '') === (b.param ?? '');

const routeFromHash = (): Route => {
  const [h, param] = window.location.hash.replace(/^#\/?/, '').split('/');
  const screen = h as Screen;
  return SCREENS.includes(screen) ? { screen, param } : { screen: 'dash' };
};

/** Current screen (+ optional id), mirrored in the URL hash so reloads and back/forward work.
 *  Leaving a screen with unsaved work asks first (lib/leaveGuard). */
function useScreen(): [Route, (s: Screen, param?: string) => void, (s: Screen) => void] {
  const [route, setRoute] = useState<Route>(routeFromHash);
  const current = useRef(route);
  const show = (r: Route) => { current.current = r; setRoute(r); };
  useEffect(() => {
    const onHash = () => {
      const next = routeFromHash();
      if (sameRoute(next, current.current)) return;  // our own go(), or no real change
      if (!leaveGuarded()) { show(next); return; }
      // Back/forward or an edited URL with unsaved work: put the address back while asking,
      // and move only if they agree to discard it.
      const { screen, param } = current.current;
      history.replaceState(history.state, '', '#' + hashFor(screen, param));
      whenLeaveOk(() => { show(next); history.replaceState(history.state, '', '#' + hashFor(next.screen, next.param)); });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = useCallback((s: Screen, param?: string) => {
    const next = { screen: s, param };
    const move = () => {
      // Home and the Log hours panel over it are one page: opening or closing the panel keeps the scroll.
      const home = (x: Screen) => x === 'dash' || x === 'log';
      const stay = home(s) && home(current.current.screen);
      show(next);
      window.location.hash = hashFor(s, param);
      if (!stay) window.scrollTo({ top: 0 });
    };
    if (sameRoute(next, current.current)) move(); else whenLeaveOk(move);
  }, []);
  /** Moves without adding a history step: closing the Log hours panel, so Back doesn't reopen it. */
  const replace = useCallback((s: Screen) => {
    show({ screen: s });
    const h = hashFor(s);
    history.replaceState(history.state, '', location.pathname + location.search + (h ? '#' + h : ''));
  }, []);
  return [route, go, replace];
}

export interface ScreenProps { go: (s: Screen, param?: string) => void }

const isArea = (x: string | undefined): x is AreaKey => x === 'vps' || x === 'pd' || x === 'pf';

/** The token in an approval link (#/approve/<token>), or null. Kept in the hash so it never reaches server logs. */
const approveTokenFromHash = () => window.location.hash.match(/^#\/?approve\/([^/?#]+)/)?.[1] ?? null;

// Night colors only for now (SPEC §3): there is no theme switch, so nothing reads the old
// 'theme' preference. A daytime forest can bring it back later.
export function App() {
  const [approveToken, setApproveToken] = useState(approveTokenFromHash);
  useEffect(() => {
    const onHash = () => setApproveToken(approveTokenFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div className="app">
      {!isConfigured ? <Setup />
        // Approval links work without an account and without loading anyone's data.
        : approveToken ? <ApprovePage token={approveToken} />
        : <StoreProvider><Shell /></StoreProvider>}
      <ConfirmHost />
    </div>
  );
}

function Shell() {
  const { session, authReady, recovering, setRecovering, snapshot, social, loading, error, reload, api } = useStore();
  const [{ screen, param }, go, replace] = useScreen();
  const [replayTour, setReplayTour] = useState(false);

  if (!authReady) return <LoadingSkeleton />;
  if (!session) return <AuthScreen />;
  if (recovering) return <ResetPassword onDone={() => { setRecovering(false); go('dash'); }} onCancel={() => { setRecovering(false); void api.signOut(); }} />;
  // The full error page is only for a first load that fails. Once data is on screen,
  // a failed refresh shows a bar instead (Frame), so a good save is never hidden behind it.
  if (error && !snapshot) return <Centered><p>Couldn't load your data: {error}</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn btn-primary" onClick={() => void reload()}>Try again</button><button className="btn btn-secondary" onClick={() => void api.signOut()}>Sign out</button></div></Centered>;
  if (!snapshot) return <LoadingSkeleton />;
  if (!snapshot.profile.onboarded_at || replayTour) {
    // The tour's last step can open Log hours straight away, so a new account reaches its first saved hours.
    return <Onboarding onDone={to => { setReplayTour(false); go(to ?? 'dash'); }} replay={replayTour} />;
  }

  return (
    <Frame screen={screen} go={go} name={snapshot.profile.display_name} avatarUrl={snapshot.profile.avatar_url}
      counts={{ friends: social.requests.length, exp: snapshot.expeditionInvites.length }}
      refresh={error ? { onRetry: () => void reload(), busy: loading } : null}
      wide={WIDE.includes(screen)} busy={loading}>
      {/* #/log is Home with the Log hours panel open (#/log/vps|pd|pf picks the area). One element for both, so Home stays put. */}
      {(screen === 'dash' || screen === 'log') && (
        <Dashboard go={go} log={screen === 'log' ? { area: isArea(param) ? param : undefined } : null} onCloseLog={() => replace('dash')} />
      )}
      {screen === 'goals' && <Goals go={go} area={isGoalArea(param) ? param : undefined} />}
      {screen === 'exp' && <Expedition go={go} />}
      {screen === 'friends' && <Friends go={go} shareParam={param} />}
      {screen === 'friend' && <FriendProfileScreen go={go} friendId={param ?? ''} />}
      {screen === 'book' && <RecordBook go={go} />}
      {screen === 'resources' && <Resources go={go} />}
      {screen === 'settings' && <Settings go={go} part={isSettingsPart(param) ? param : undefined} onReplayTour={() => setReplayTour(true)} />}
    </Frame>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div style={{ minHeight: '60vh', display: 'grid', placeContent: 'center', textAlign: 'center', gap: 12, padding: 'var(--space-6)' }} className="text-muted">{children}</div>;
}
