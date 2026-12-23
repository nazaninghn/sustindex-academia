'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLang } from '@/lib/i18n';

/** Asks before something is deleted for good. It is open while it is mounted. */
export default function ConfirmDelete({ title, item, children, onConfirm, onClose }: {
  title: string;
  /** Name of what will be deleted. */
  item: string;
  /** What goes with it and what stays. */
  children: ReactNode;
  /** Deletes it; the dialog stays open with a message when this fails. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const { lang } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Layout effect: close() gives the focus back to the button that opened the dialog,
  // which works only while the dialog is still in the page.
  useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onConfirm();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="cd"
      aria-labelledby="cd-title"
      aria-describedby="cd-text"
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <div className="cd-body">
        <h2 id="cd-title">{title}</h2>
        <div id="cd-text">
          <p className="cd-item">{item}</p>
          {children}
        </div>
        {failed && (
          <p role="alert" className="cd-error">
            {lang === 'tr' ? 'Silinemedi. Lütfen tekrar deneyin.' : 'It could not be deleted. Please try again.'}
          </p>
        )}
        {/* "Cancel" comes first, so it has the focus when the dialog opens. */}
        <div className="cd-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            {lang === 'tr' ? 'Vazgeç' : 'Cancel'}
          </button>
          <button type="button" className="btn btn-danger" onClick={confirm} disabled={busy} aria-busy={busy}>
            {busy
              ? (lang === 'tr' ? 'Siliniyor…' : 'Deleting…')
              : (lang === 'tr' ? 'Kalıcı olarak sil' : 'Delete permanently')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
