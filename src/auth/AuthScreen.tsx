import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Field, Notice, useAsync } from '../components/ui';
import { AuthFrame } from './AuthFrame';
import { authMessage, problemAtStart, type AuthMode } from './authMessages';

type Mode = Exclude<AuthMode, 'reset'>;
/** A message already in plain words, ready to show. */
class Shown extends Error {}

export function AuthScreen() {
  // An expired or used email link brings people back here: say so, on Sign in, where Forgot password is.
  const [linkNote, setLinkNote] = useState(problemAtStart);
  const [mode, setMode] = useState<Mode>(problemAtStart ? 'signin' : 'signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmSent, setConfirmSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const { busy, error, run, setError } = useAsync();

  // Take the error out of the address, so a reload doesn't show it again.
  useEffect(() => {
    if (problemAtStart) history.replaceState(history.state, '', location.pathname + '#/');
  }, []);

  const pick = (m: Mode) => { setMode(m); setResetSent(false); setConfirmSent(false); setError(null); if (m !== 'signin') setLinkNote(null); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const fail = (err: unknown): never => { throw new Shown(authMessage(err, mode)); };
      try {
        if (mode === 'forgot') {
          // The link in the email brings the person back here with a recovery session; App then shows ResetPassword.
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' });
          if (error) fail(error);
          setResetSent(true);
        } else if (mode === 'signup') {
          const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() } } });
          if (error) fail(error);
          if (!data.session) setConfirmSent(true); // the project asks new accounts to confirm their email
        } else {
          const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
          if (error) fail(error);
        }
      } catch (err) {
        // Network failures throw instead of returning an error.
        if (err instanceof Shown) throw err;
        fail(err);
      }
    });
  };

  return (
    <AuthFrame>
      <div className="auth-intro">
        <h1>Track your Congressional Award, together.</h1>
        <p className="lede">Log hours in the three program areas, plan your expedition, and see whether you're on pace for your level.</p>
      </div>

      <form className="card auth-card" onSubmit={submit}>
        <div className="auth-switch" role="group" aria-label="Account">
          {(['signup', 'signin'] as Mode[]).map(m => (
            <button key={m} type="button" aria-pressed={mode === m || (m === 'signin' && mode === 'forgot')} onClick={() => pick(m)}>
              {m === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          ))}
        </div>

        {confirmSent ? (
          <>
            <Notice kind="ok">Check your email. We sent a link to <strong>{email}</strong>. Open it, then come back here and sign in.</Notice>
            <p className="small muted auth-alt">
              Wrong address? <button type="button" className="link-btn" onClick={() => setConfirmSent(false)}>Use a different email</button>
            </p>
          </>
        ) : mode === 'forgot' ? (
          <>
            <div>
              <h2 className="auth-card-title">Forgot your password?</h2>
              <p className="small muted" style={{ margin: '4px 0 0' }}>Enter your email and we'll send a link to choose a new password.</p>
            </div>
            {resetSent ? (
              <Notice kind="ok">Check your email. If <strong>{email}</strong> has an account, we sent a link to choose a new password. Open it on this device.</Notice>
            ) : (
              <>
                <Field label="Email">
                  <input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@school.edu" autoFocus />
                </Field>
                {error && <Notice kind="block">{error}</Notice>}
                <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
              </>
            )}
            <p className="small muted auth-alt"><button type="button" className="link-btn" onClick={() => pick('signin')}>Back to sign in</button></p>
          </>
        ) : (
          <>
            {linkNote && mode === 'signin' && <Notice kind="block">{linkNote}</Notice>}
            {mode === 'signup' && (
              <Field label="Your name" hint="Friends you add see this name.">
                <input className="input" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
              </Field>
            )}
            <Field label="Email">
              <input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@school.edu" />
            </Field>
            <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
              <input className="input" type="password" required minLength={mode === 'signup' ? 8 : undefined} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            </Field>
            {error && <Notice kind="block">{error}</Notice>}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? (mode === 'signup' ? 'Creating your account…' : 'Signing in…') : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
            {mode === 'signin' && (
              <p className="small muted auth-alt" style={{ textAlign: 'right' }}>
                <button type="button" className="link-btn" onClick={() => pick('forgot')}>Forgot password?</button>
              </p>
            )}
          </>
        )}
      </form>

      <ul className="auth-points">
        <li><strong>Rules checked as you log.</strong> Paid work, private businesses and hours from before you registered are caught before you save.</li>
        <li><strong>Pace, not just totals.</strong> Each area shows whether your current pace finishes before your 24th birthday.</li>
        <li><strong>Friends, no leaderboard.</strong> Share hours and pace with people you choose. Notes and validators stay private.</li>
      </ul>
    </AuthFrame>
  );
}
