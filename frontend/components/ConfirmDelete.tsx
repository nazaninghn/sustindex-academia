'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLang } from '@/lib/i18n';

/** Asks before something is deleted for good. It is open while it is mounted. */
export default function ConfirmDelete({ title, item, children, field, ready = true, errorText, onConfirm, onClose }: {
  title: string;
  /** Name of what will be deleted. */
  item: string;
  /** What goes with it and what stays. */
  children: ReactNode;
  /** Something to fill in first, a password for example. */
  field?: ReactNode;
  /** False while the field is still empty. */
  ready?: boolean;
  /** Message for a failure the person can do something about; '' for the usual one. */
  errorText?: (status?: number) => string;
  /** Deletes it; the dialog stays open with a message when this fails. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const { lang } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Layout effect: close() gives the focus back to the button that opened the dialog,
  // which works only while the dialog is still in the page.
  useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (err: unknown) {
      setError(errorText?.((err as { response?: { status?: number } })?.response?.status)
        || (lang === 'tr' ? 'Silinemedi. Lütfen tekrar deneyin.' : 'It could not be deleted. Please try again.'));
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
      <form className="cd-body" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) confirm(); }}>
        <h2 id="cd-title">{title}</h2>
        <div id="cd-text">
          <p className="cd-item">{item}</p>
          {children}
        </div>
        {field}
        {error && <p role="alert" className="cd-error">{error}</p>}
        {/* "Cancel" comes before "Delete", so it has the focus when the dialog opens without a field. */}
        <div className="cd-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            {lang === 'tr' ? 'Vazgeç' : 'Cancel'}
          </button>
          <button type="submit" className="btn btn-danger" disabled={busy || !ready} aria-busy={busy}>
            {busy
              ? (lang === 'tr' ? 'Siliniyor…' : 'Deleting…')
              : (lang === 'tr' ? 'Kalıcı olarak sil' : 'Delete permanently')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
