// One screen at a time can ask to be warned before the user navigates away
// (Goals with unsaved edits). App's navigation checks it; closing or reloading
// the tab gets the browser's own prompt.
import { useEffect } from 'react';
import { askConfirm } from '../components/ConfirmDialog';

let message: string | null = null;

/** Whether leaving now would lose something. */
export const leaveGuarded = () => message !== null;

/**
 * Run `go` now if there is nothing to lose; otherwise ask in the in-page dialog and run it only if
 * the person agrees to discard their changes.
 */
export function whenLeaveOk(go: () => void): void {
  if (message === null) { go(); return; }
  void askConfirm({ title: message, body: 'What you typed is not saved yet.', confirm: 'Discard changes', cancel: 'Keep editing', danger: true })
    .then(ok => { if (ok) go(); });
}

/** While `active`, warn with `msg` before navigating away or closing the tab. */
export function useLeaveGuard(active: boolean, msg: string) {
  useEffect(() => {
    if (!active) return;
    message = msg;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onUnload);
    return () => { if (message === msg) message = null; window.removeEventListener('beforeunload', onUnload); };
  }, [active, msg]);
}
