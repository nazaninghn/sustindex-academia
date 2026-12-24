'use client';

import { useLang } from '@/lib/i18n';

/** In place of a list that did not load: an empty list would tell the user that nothing is there. */
export default function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { lang } = useLang();
  return (
    <div role="alert" style={{ padding: '40px 24px', textAlign: 'center', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 6 }}>
      <p style={{ marginBottom: 16, fontSize: 14, color: 'var(--danger)' }}>{message}</p>
      <button type="button" className="btn btn-outline" onClick={onRetry}>
        {lang === 'tr' ? 'Tekrar Dene' : 'Try Again'}
      </button>
    </div>
  );
}
