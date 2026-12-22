'use client';

import DownloadButton from '@/components/DownloadButton';
import { documentDownloadPath } from '@/lib/api';
import { useLang } from '@/lib/i18n';

/** An uploaded document in a result page; a click downloads it. */
export default function DocumentCard({ doc }: { doc: { id: number; title: string; file_size_display?: string } }) {
  const { lang } = useLang();
  return (
    <DownloadButton path={documentDownloadPath(doc.id)} name={doc.title} className="dl-card">
      <span style={{ fontSize: 16 }}>📎</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--ink)', overflowWrap: 'anywhere' }}>{doc.title}</span>
        {doc.file_size_display && (
          <span style={{ display: 'block', fontSize: 10.5, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
            {doc.file_size_display}
          </span>
        )}
      </span>
      <span className="no-print" style={{ fontSize: 10, color: 'var(--olive-deep)' }}>{lang === 'tr' ? 'İndir' : 'Download'} ↓</span>
    </DownloadButton>
  );
}
