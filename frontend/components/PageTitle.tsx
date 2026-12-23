'use client';
import { usePathname } from 'next/navigation';
import { useLang } from '@/lib/i18n';
import { pageTitle } from '@/lib/page-titles';
import { plainPath } from '@/lib/site-paths';

/**
 * Names the page in the browser tab, in the language of the user. React puts the element into <head>, on the server
 * too, so search engines see the name of each page. It is the only place that sets a title: with a second
 * one in the metadata the browser shows whichever React adds last.
 */
export default function PageTitle() {
  const path = plainPath(usePathname() ?? '');
  const { lang } = useLang();
  return <title>{pageTitle(path, lang)}</title>;
}
