'use client';
import { useLang } from '@/lib/i18n';

/** <html> with the language of the page, for screen readers, browser translation and search engines. */
export default function HtmlTag({ children }: { children: React.ReactNode }) {
  const { lang } = useLang();
  // suppressHydrationWarning: browser extensions write attributes of their own into this element.
  return (
    <html lang={lang} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
