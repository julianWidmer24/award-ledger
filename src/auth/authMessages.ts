// Sign-in, sign-up and password messages in plain words (SPEC §7: say what happened and what to do
// next). Supabase's own messages ("Invalid login credentials") are written for developers.

export type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';

export function authMessage(e: unknown, mode: AuthMode): string {
  const err = (e ?? {}) as { message?: string; code?: string; status?: number };
  const raw = typeof e === 'string' ? e : err.message ?? '';
  const msg = raw.toLowerCase();
  const code = err.code ?? '';
  const is = (codes: string[], ...words: string[]) => codes.includes(code) || words.some(w => msg.includes(w));

  if (is(['invalid_credentials'], 'invalid login credentials'))
    return "That email and password don't match. Check them and try again, or use Forgot password.";
  if (is(['email_not_confirmed'], 'email not confirmed'))
    return 'Confirm your email first. Open the link we sent you, then sign in.';
  if (is(['user_already_exists', 'email_exists'], 'already registered', 'already been registered'))
    return 'There is already an account for that email. Sign in instead, or use Forgot password.';
  if (is(['same_password'], 'different from the old password'))
    return 'That is your current password. Choose a new one.';
  if (is(['weak_password'], 'password should', 'password is too weak'))
    return 'Choose a stronger password: at least 8 characters, mixing letters and numbers.';
  if (is(['over_email_send_rate_limit'], 'email rate limit'))
    return 'Too many sign-up or reset emails have gone out in the last hour. Try again in about an hour.';
  if (is(['over_request_rate_limit'], 'rate limit', 'too many requests') || err.status === 429)
    return 'Too many tries in a short time. Wait a few minutes, then try again.';
  if (is(['session_not_found', 'session_expired', 'refresh_token_not_found'], 'auth session missing'))
    return mode === 'reset'
      ? 'This reset link has expired. Go back to sign in and send yourself a new one.'
      : 'Your session ended. Sign in again.';
  if (is(['email_address_invalid', 'validation_failed'], 'invalid format', 'unable to validate email'))
    return 'Check the email address. It should look like name@example.org.';
  if (is([], 'failed to fetch', 'network', 'load failed'))
    return "Couldn't reach Award Ledger. Check your connection and try again.";
  const said = raw.trim() || 'Something went wrong';
  return `${said}${/[.!?]$/.test(said) ? '' : '.'} Try again in a moment.`;
}

/**
 * An email link (confirm account, reset password) that came back with an error, such as one that
 * expired or was already used. Supabase puts the error in the address: after # or after ?.
 */
export function linkProblem(href: string): string | null {
  const url = new URL(href);
  const fromHash = new URLSearchParams(url.hash.replace(/^#\/?/, ''));
  const get = (k: string) => fromHash.get(k) ?? url.searchParams.get(k);
  const code = get('error_code');
  if (!code && !get('error')) return null;
  const what = code === 'otp_expired' ? 'has expired or was already used' : "didn't work";
  return `That email link ${what}. If you were resetting your password, send yourself a new link. If you were confirming your account, try signing in.`;
}

/** Read once when the app loads, before anything changes the address. */
export const problemAtStart: string | null = typeof location === 'undefined' ? null : linkProblem(location.href);
