'use client';
import { usePathname } from 'next/navigation';
import { addressIn, hasTwoLanguages, plainPath, PUBLIC_PAGES } from '@/lib/site-paths';

/**
 * Tells search engines the main address of a public page (the site also answers under its vercel.app name) and the
 * address of the same page in the other language. React puts the elements into <head>, on the server too.
 *
 * Not in the metadata of the pages: the language switch changes the address without loading a page, and the share
 * button of a phone sends the address that is written here.
 */
export default function PageAddress({ site }: { site: string }) {
  const path = usePathname() ?? '';
  const page = plainPath(path);
  if (!PUBLIC_PAGES.includes(page)) return null;
  return (
    <>
      <link rel="canonical" href={site + path} />
      {hasTwoLanguages(page) && (
        <>
          <link rel="alternate" hrefLang="en" href={site + addressIn('en', page)} />
          <link rel="alternate" hrefLang="tr" href={site + addressIn('tr', page)} />
          {/* For all other languages: this address changes to Turkish by itself for a visitor who prefers it. */}
          <link rel="alternate" hrefLang="x-default" href={site + page} />
        </>
      )}
    </>
  );
}
