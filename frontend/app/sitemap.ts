import type { MetadataRoute } from 'next';
import { addressIn, hasTwoLanguages, PUBLIC_PAGES } from '@/lib/site-paths';
import { SITE_URL } from '@/lib/site-url';

/** /sitemap.xml: the pages a visitor can read without an account, each language with its own address. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.flatMap((page) => {
    if (!hasTwoLanguages(page)) return [{ url: SITE_URL + page }];
    const [en, tr] = [SITE_URL + addressIn('en', page), SITE_URL + addressIn('tr', page)];
    const alternates = { languages: { en, tr, 'x-default': en } };
    return [{ url: en, alternates }, { url: tr, alternates }];
  });
}
