'use client';
import { usePathname } from 'next/navigation';
import { useLang } from '@/lib/i18n';
import { addressIn, hasTwoLanguages } from '@/lib/site-paths';

export default function LangToggle({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useLang();
  const path   = usePathname() ?? '';
  const linked = hasTwoLanguages(path);
  const border = dark ? 'rgba(249,239,229,0.4)' : 'var(--ink)';
  const fg     = dark ? 'var(--cream)' : 'var(--ink)';

  return (
    <div style={{
      display: 'inline-flex', gap: 0,
      border: `1px solid ${border}`, borderRadius: 999, padding: 2,
      fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 10,
      fontWeight: 500, letterSpacing: '0.05em',
    }}>
      {(['en', 'tr'] as const).map((l) => {
        const style: React.CSSProperties = {
          padding: '3px 9px', borderRadius: 999, cursor: 'pointer',
          background: lang === l ? (dark ? 'var(--cream)' : 'var(--ink)') : 'transparent',
          color: lang === l ? (dark ? 'var(--ink)' : 'var(--cream)') : fg,
          border: 'none', fontFamily: 'inherit', fontWeight: 500, fontSize: 10,
          textTransform: 'uppercase', textDecoration: 'none', lineHeight: 'normal',
        };
        if (!linked) return <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} style={style}>{l}</button>;
        // A link, so that search engines find the page in the other language. A plain click changes it in place.
        return (
          <a
            key={l}
            href={addressIn(l, path)}
            hrefLang={l}
            aria-current={lang === l ? 'true' : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              setLang(l);
            }}
            style={style}
          >
            {l}
          </a>
        );
      })}
    </div>
  );
}
