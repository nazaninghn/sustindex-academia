'use client';

import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { downloadFile } from '@/lib/api';
import { downloadErrorText } from '@/lib/download';
import { useLang } from '@/lib/i18n';

/** Downloads a file from an API endpoint that needs a login, and says so when it fails. */
export default function DownloadButton({ path, name, className = '', style, children }: {
  path: string;
  /** Used when the server sends no file name. */
  name: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { lang } = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      await downloadFile(path, name);
    } catch (err) {
      setError(downloadErrorText((err as { response?: { status?: number } })?.response?.status, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="dl">
      {/* print-keep: the print styles hide buttons, but a report should still name its documents */}
      <button type="button" className={`dl-btn print-keep ${className}`} style={style} onClick={start} disabled={busy} aria-busy={busy}>
        {children}
      </button>
      {error && <span role="alert" className="dl-error">{error}</span>}
    </span>
  );
}
