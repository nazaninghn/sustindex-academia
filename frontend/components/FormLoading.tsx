'use client';
import { useLang } from '@/lib/i18n';

/** Stands where the form of /login or /register will be, as high as the form, until it is known whether the visitor
 *  is signed in. The server sends the page with this: a form there could be submitted before the page works. */
export default function FormLoading({ height }: { height: number }) {
  const { t } = useLang();
  return (
    <div style={{ minHeight: height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: 'var(--ink-3)', letterSpacing: '0.1em' }}>{t('t_loading_auth')}</span>
    </div>
  );
}
