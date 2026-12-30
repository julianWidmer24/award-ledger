import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Field, Notice, useAsync } from '../components/ui';
import { AuthFrame } from './AuthFrame';
import { authMessage } from './authMessages';

/** Shown after someone follows a password-reset email link (Supabase fires PASSWORD_RECOVERY). */
export function ResetPassword({ onDone, onCancel }: { onDone: () => void; /** Leave without changing it: signs out, back to Sign in. */ onCancel: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const { busy, error, run, setError } = useAsync();
  const mismatch = confirm.length > 0 && password !== confirm;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setError("The two passwords don't match. Type the same one twice."); return; }
    void run(async () => {
      let failed: unknown = null;
      try { failed = (await supabase.auth.updateUser({ password })).error; } catch (err) { failed = err; }
      if (failed) throw new Error(authMessage(failed, 'reset'));
      onDone();
    });
  };

  return (
    <AuthFrame>
      <form className="card auth-card" onSubmit={submit}>
        <div>
          <h1 className="auth-card-title">Choose a new password</h1>
          <p className="small muted" style={{ margin: '4px 0 0' }}>The link in your email signed you in. Choose a new password and you'll go straight to Home.</p>
        </div>
        <Field label="New password" hint="At least 8 characters.">
          <input className="input" type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" autoFocus />
        </Field>
        <Field label="Type it again">
          <input className="input" type="password" required value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" aria-invalid={mismatch} />
        </Field>
        {mismatch && <Notice kind="block">The two passwords don't match yet.</Notice>}
        {error && !mismatch && <Notice kind="block">{error}</Notice>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || password.length < 8 || mismatch}>
          {busy ? 'Saving…' : 'Save new password'}
        </button>
        <p className="small muted auth-alt"><button type="button" className="link-btn" onClick={onCancel} disabled={busy}>Back to sign in</button></p>
      </form>
    </AuthFrame>
  );
}
