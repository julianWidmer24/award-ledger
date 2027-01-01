// @vitest-environment jsdom
// The total on the page a validator reaches from the approval email.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ hours: 1 }));
vi.mock('../../src/lib/supabase', () => ({
  errorMessage: String,
  supabase: { rpc: async () => ({ error: null, data: {
    state: 'ok', kind: 'entries', participant: 'Alex Kim', approver_name: 'Maria Chen',
    items: [{ id: 'i1', snapshot: { date: '2026-12-31', hours: h.hours, activity: 'Food bank', area: 'vps', description: null } }],
  } }) },
}));
import { ApprovePage } from '../../src/screens/Approve';

afterEach(cleanup);

it.each([[1, '(1 hour in all)'], [1.5, '(1.5 hours in all)']])('%s h reads "%s"', async (hours, text) => {
  h.hours = hours;
  render(<ApprovePage token="t" />);
  expect(await screen.findByText(new RegExp(text.replace(/[().]/g, '\\$&')))).toBeTruthy();
});
