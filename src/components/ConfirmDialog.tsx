// One small in-page dialog for "are you sure?" (SPEC §8), in place of the browser's confirm() box.
// It names what will happen, and its main button says the action ("Delete entry"), not "OK".
// Built on <dialog>: it dims the page, keeps keyboard focus inside, and Escape means no.
//
//   if (await askConfirm({ title: 'Delete this entry?', body: 'This can’t be undone.', confirm: 'Delete entry', danger: true })) …
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ConfirmAsk {
  title: string;
  body?: string;
  /** The button that goes ahead, named for what it does. */
  confirm: string;
  /** The button that changes nothing. Default "Cancel". */
  cancel?: string;
  /** Deleting, removing or leaving: the go-ahead button uses the warning colors. */
  danger?: boolean;
}

type Pending = ConfirmAsk & { resolve: (ok: boolean) => void };
let show: ((ask: ConfirmAsk) => Promise<boolean>) | null = null;

/** Ask, and resolve true only if they press the go-ahead button. */
export function askConfirm(ask: ConfirmAsk): Promise<boolean> {
  // Without the host on the page (it is mounted once in App), fall back to the browser's own box.
  if (!show) return Promise.resolve(window.confirm([ask.title, ask.body].filter(Boolean).join('\n\n')));
  return show(ask);
}

/** Mounted once, in App. */
export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const current = useRef<Pending | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<Element | null>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    show = ask => new Promise<boolean>(resolve => {
      current.current?.resolve(false);                 // a newer question replaces an unanswered one
      returnTo.current = document.activeElement;
      current.current = { ...ask, resolve };
      setPending(current.current);
    });
    return () => { show = null; };
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d || !pending) return;
    if (typeof d.showModal === 'function' && !d.open) d.showModal(); else d.setAttribute('open', '');
  }, [pending]);

  const answer = (ok: boolean) => {
    const p = current.current;
    current.current = null;
    setPending(null);
    const d = dialog.current;
    if (d?.open && typeof d.close === 'function') d.close(); else d?.removeAttribute('open');
    (returnTo.current as HTMLElement | null)?.focus?.();   // back to the button that asked
    p?.resolve(ok);
  };

  if (!pending) return null;
  return createPortal(
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={titleId} aria-describedby={pending.body ? bodyId : undefined}
      onCancel={e => { e.preventDefault(); answer(false); }}
      onClick={e => { if (e.target === e.currentTarget) answer(false); }}>
      <div className="confirm-box">
        <h2 id={titleId}>{pending.title}</h2>
        {pending.body && <p id={bodyId}>{pending.body}</p>}
        <div className="confirm-actions">
          {/* Focus starts on the safe choice. */}
          <button type="button" className="btn btn-secondary" autoFocus onClick={() => answer(false)}>{pending.cancel ?? 'Cancel'}</button>
          <button type="button" className={`btn ${pending.danger ? 'btn-warn' : 'btn-primary'}`} onClick={() => answer(true)}>{pending.confirm}</button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
