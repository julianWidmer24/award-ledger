// One screen at a time can ask to be warned before the user navigates away
// (Goals with unsaved edits). App's navigation checks it; closing or reloading
// the tab gets the browser's own prompt.
import { useEffect } from 'react';

let message: string | null = null;

/** True if there is nothing to lose, or the user agreed to discard it. */
export function confirmLeave(): boolean {
  return message === null || window.confirm(message);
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
