// @vitest-environment jsdom
// The approval page works without an account (a private window): the link opens without signing in
// or loading anyone's data, the approver decides each item, and every expired or used link says so.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ view: null as unknown, rpc: null as unknown as ReturnType<typeof vi.fn> }));
vi.mock('../../src/lib/supabase', () => ({
  isConfigured: true,
  supabase: { rpc: (...a: unknown[]) => h.rpc(...a), auth: {} },
  errorMessage: (e: unknown) => String(e),
}));
// If App tried to sign anyone in or load their data, this would fail the test.
vi.mock('../../src/store', () => ({
  StoreProvider: () => { throw new Error('The approval page must not need an account'); },
  useStore: () => { throw new Error('no store'); },
  useSnapshot: () => { throw new Error('no store'); },
  usePref: (_k: string, f: string) => [f, () => {}],
}));

import { App } from '../../src/App';

const items = [
  { id: 'i1', snapshot: { date: '2026-12-01', hours: 2, activity: 'Food bank', area: 'vps', description: 'Sorting.' } },
  { id: 'i2', snapshot: { date: '2026-12-08', hours: 1.25, activity: 'Food bank', area: 'vps', description: null } },
];
beforeEach(() => {
  window.location.hash = '#/approve/tok123';
  h.view = { state: 'ok', kind: 'entries', approver_role: 'validator', approver_name: 'Maria Chen', participant: 'Alex Kim', expires_at: '2027-01-20T00:00:00Z', items };
  h.rpc = vi.fn(async (name: string, args: { p_decisions?: { decision: string }[] }) =>
    name === 'approval_view' ? { data: h.view, error: null }
      : { data: { state: 'done', approved: args.p_decisions!.filter(d => d.decision === 'approved').length, returned: args.p_decisions!.filter(d => d.decision === 'returned').length }, error: null });
});
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('Approval page, no account needed', () => {
  it('opens from the link without signing in, and sends one answer', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Alex Kim asked you to confirm 2 sessions' });
    expect(h.rpc).toHaveBeenCalledWith('approval_view', { p_token: 'tok123' });
    expect(screen.queryByRole('navigation')).toBeNull();                 // no menu
    expect(screen.getByText('1.25 h')).toBeTruthy();

    const [first, second] = screen.getAllByRole('radiogroup', { name: 'Your decision' });
    fireEvent.click(first.querySelector('[role=radio]')!);               // Approve
    expect(screen.getByText('1 of 2 decided')).toBeTruthy();
    fireEvent.click(second.querySelectorAll('[role=radio]')[1]);         // Return
    expect(second.querySelectorAll('[role=radio]')[1].getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByLabelText(/What needs fixing/), { target: { value: 'That was 1 hour.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit my answer' }));

    await screen.findByRole('heading', { name: 'Thank you, Maria Chen' });
    expect(screen.getByText(/You approved 1 and returned 1 sessions?/)).toBeTruthy();
    expect(h.rpc).toHaveBeenCalledWith('approval_respond', expect.objectContaining({
      p_token: 'tok123', p_name: 'Maria Chen',
      p_decisions: [{ item_id: 'i1', decision: 'approved', note: '' }, { item_id: 'i2', decision: 'returned', note: 'That was 1 hour.' }],
    }));
  });

  it('asks for every decision before sending', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decide 2 more' }));
    expect(await screen.findByText('Choose approve or return for all 2 remaining items.')).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalledWith('approval_respond', expect.anything());
  });

  it.each([
    ['used', 'Already answered'], ['expired', 'This link has expired'], ['cancelled', 'Request cancelled'],
    ['replaced', 'A newer email was sent'], ['invalid', 'This link is not valid'],
  ])('a %s link says so', async (state, title) => {
    h.view = { state };
    render(<App />);
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Submit/ })).toBeNull();
  });
});
