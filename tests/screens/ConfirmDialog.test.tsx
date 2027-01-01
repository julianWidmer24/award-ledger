// @vitest-environment jsdom
// The in-page "are you sure?" dialog that replaces the browser's confirm() box (SPEC §8), and the
// unsaved-changes guard that now uses it.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmHost, askConfirm } from '../../src/components/ConfirmDialog';
import { useLeaveGuard, whenLeaveOk } from '../../src/lib/leaveGuard';

afterEach(cleanup);

const ask = () => askConfirm({ title: 'Delete this entry?', body: 'This can’t be undone.', confirm: 'Delete entry', danger: true });

describe('ConfirmDialog', () => {
  it('names what will happen, and says yes only for the go-ahead button', async () => {
    render(<ConfirmHost />);
    let answer: Promise<boolean>;
    act(() => { answer = ask(); });
    const dialog = await screen.findByRole('dialog', { hidden: true });
    expect(dialog.textContent).toContain('Delete this entry?');
    expect(dialog.textContent).toContain('This can’t be undone.');
    expect(document.activeElement?.textContent).toBe('Cancel');          // focus starts on the safe choice
    fireEvent.click(screen.getByRole('button', { name: 'Delete entry', hidden: true }));
    await expect(answer!).resolves.toBe(true);
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it('Cancel, Escape and a click outside all mean no', async () => {
    render(<ConfirmHost />);
    for (const how of ['cancel', 'escape', 'outside'] as const) {
      let answer: Promise<boolean>;
      act(() => { answer = ask(); });
      const dialog = await screen.findByRole('dialog', { hidden: true });
      if (how === 'cancel') fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: true }));
      if (how === 'escape') fireEvent(dialog, new Event('cancel', { cancelable: true }));
      if (how === 'outside') fireEvent.click(dialog);
      await expect(answer!).resolves.toBe(false);
    }
  });

  it('a newer question replaces one left unanswered', async () => {
    render(<ConfirmHost />);
    let first: Promise<boolean>, second: Promise<boolean>;
    act(() => { first = ask(); });
    act(() => { second = askConfirm({ title: 'Remove Leo as a friend?', confirm: 'Remove friend' }); });
    await expect(first!).resolves.toBe(false);
    expect(screen.getByRole('dialog', { hidden: true }).textContent).toContain('Remove Leo');
    fireEvent.click(screen.getByRole('button', { name: 'Remove friend', hidden: true }));
    await expect(second!).resolves.toBe(true);
  });
});

describe('unsaved changes guard', () => {
  function Dirty({ on }: { on: boolean }) { useLeaveGuard(on, 'Discard your unsaved changes to the goal?'); return null; }

  it('moves at once when there is nothing to lose', () => {
    render(<><ConfirmHost /><Dirty on={false} /></>);
    let moved = false;
    whenLeaveOk(() => { moved = true; });
    expect(moved).toBe(true);
  });

  it('asks first, and moves only after Discard changes', async () => {
    render(<><ConfirmHost /><Dirty on /></>);
    let moved = 0;
    act(() => whenLeaveOk(() => { moved++; }));
    expect(moved).toBe(0);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing', hidden: true }));
    await act(async () => {});
    expect(moved).toBe(0);
    act(() => whenLeaveOk(() => { moved++; }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes', hidden: true }));
    await act(async () => {});
    expect(moved).toBe(1);
  });
});
