// @vitest-environment jsdom
// Send for validation: a returned entry starts unticked, with a hint, until it has been changed since
// it came back. Its tag uses the shared wording, "Sent back".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Snapshot } from '../../src/derive';
import { incompleteSnapshot } from '../print/fixtures';

vi.mock('../../src/store', () => ({ useStore: () => ({ api: {}, session: { user: { id: 'u1', email: 'me@example.org' } } }) }));
vi.mock('../../src/lib/supabase', () => ({ isConfigured: true, supabase: {}, errorMessage: (e: unknown) => String(e) }));
import { SendPanel } from '../../src/components/Approvals';

afterEach(cleanup);
const box = (text: RegExp) => screen.getByText(text).closest('label')!.querySelector('input')!;

describe('Send for validation and returned entries', () => {
  it('leaves an unchanged returned entry unticked, says why, and calls it Sent back', () => {
    render(<SendPanel s={incompleteSnapshot()} onClose={() => {}} />);
    expect(box(/Paid shift covering the front desk/).checked).toBe(false);
    expect(screen.getByText('Fix this before sending it again')).toBeTruthy();
    expect(screen.getByText('Sent back')).toBeTruthy();
    expect(screen.queryByText('Returned')).toBeNull();
    expect(screen.getByRole('button', { name: /Email validator \(1 entry\)/ })).toBeTruthy();   // only the logged one
  });

  it('ticks it once it has been changed since it came back', () => {
    const s: Snapshot = incompleteSnapshot();
    s.entries = s.entries.map(e => (e.status === 'returned' ? { ...e, description: 'Front desk, volunteer shift.' } : e));
    render(<SendPanel s={s} onClose={() => {}} />);
    expect(box(/Front desk, volunteer shift/).checked).toBe(true);
    expect(screen.queryByText('Fix this before sending it again')).toBeNull();
    expect(screen.getByText('Sent back')).toBeTruthy();
  });

  it('an unchanged returned entry can still be ticked by hand', async () => {
    const { fireEvent } = await import('@testing-library/react');
    render(<SendPanel s={incompleteSnapshot()} onClose={() => {}} />);
    fireEvent.click(box(/Paid shift covering the front desk/));
    expect(screen.getByRole('button', { name: /Email validator \(2 entries\)/ })).toBeTruthy();
  });
});
