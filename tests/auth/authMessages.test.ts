// Sign-in messages in plain words, and email links that came back expired (SPEC §7).
import { describe, expect, it } from 'vitest';
import { authMessage, linkProblem } from '../../src/auth/authMessages';

describe('sign-in messages', () => {
  it('says what happened and what to do next', () => {
    expect(authMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' }, 'signin')).toMatch(/^That email and password don't match\. .*Forgot password/);
    expect(authMessage({ message: 'Email not confirmed' }, 'signin')).toMatch(/^Confirm your email first/);
    expect(authMessage({ code: 'user_already_exists', message: 'User already registered' }, 'signup')).toMatch(/Sign in instead/);
    expect(authMessage({ code: 'same_password' }, 'reset')).toBe('That is your current password. Choose a new one.');
    expect(authMessage({ code: 'weak_password', message: 'Password should be at least 8 characters.' }, 'signup')).toMatch(/at least 8 characters/);
    expect(authMessage({ message: 'email rate limit exceeded', status: 429 }, 'forgot')).toMatch(/about an hour/);
    expect(authMessage({ status: 429, message: 'Request rate limit reached' }, 'signin')).toMatch(/Wait a few minutes/);
    expect(authMessage(new TypeError('Failed to fetch'), 'signin')).toMatch(/Check your connection/);
  });
  it('tells someone on an expired reset link to send a new one', () => {
    expect(authMessage({ message: 'Auth session missing!' }, 'reset')).toMatch(/reset link has expired.*new one/);
    expect(authMessage({ message: 'Auth session missing!' }, 'signin')).toBe('Your session ended. Sign in again.');
  });
  it('passes anything else through, with a next step', () => {
    expect(authMessage({ message: 'Database is sleeping' }, 'signin')).toBe('Database is sleeping. Try again in a moment.');
    expect(authMessage(null, 'signin')).toBe('Something went wrong. Try again in a moment.');
  });
});

describe('email links that came back with an error', () => {
  it('reads the error from after # or after ?', () => {
    expect(linkProblem('https://x.app/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toMatch(/^That email link has expired or was already used\./);
    expect(linkProblem('https://x.app/?error=access_denied&error_code=otp_expired')).toMatch(/expired/);
    expect(linkProblem('https://x.app/#error=server_error')).toMatch(/^That email link didn't work\./);
  });
  it('ignores ordinary addresses, including app screens and approval links', () => {
    expect(linkProblem('https://x.app/#/goals/vps')).toBeNull();
    expect(linkProblem('https://x.app/#/approve/abc123')).toBeNull();
    expect(linkProblem('https://x.app/')).toBeNull();
  });
});
