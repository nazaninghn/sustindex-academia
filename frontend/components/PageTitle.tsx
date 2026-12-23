'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useLang } from '@/lib/i18n';
import { pageTitle } from '@/lib/page-titles';

/** Names the page in the browser tab, in the language of the user. The server only knows the English name. */
export default function PageTitle() {
  const path = usePathname();
  const { lang } = useLang();
  useEffect(() => { document.title = pageTitle(path, lang); }, [path, lang]);
  return null;
}
