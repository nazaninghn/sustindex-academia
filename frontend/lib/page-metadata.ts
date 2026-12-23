import type { Metadata } from 'next';
import { LINK_PREVIEW, PAGE_DESCRIPTIONS, pageTitle, type DescribedPage } from '@/lib/page-titles';
import { addressIn } from '@/lib/site-paths';

/** What search engines and link previews get for a public page. Its title comes from components/PageTitle.tsx and
 *  its addresses from components/PageAddress.tsx, because both change in the browser with the language. */
export function pageMetadata(page: DescribedPage, lang: 'en' | 'tr' = 'en'): Metadata {
  const description = PAGE_DESCRIPTIONS[page][lang];
  return {
    description,
    openGraph: {
      ...LINK_PREVIEW,
      title: pageTitle(page, lang),
      description,
      url: addressIn(lang, page),
      locale: lang === 'tr' ? 'tr_TR' : 'en_US',
      alternateLocale: lang === 'tr' ? 'en_US' : 'tr_TR',
      images: { url: '/opengraph-image.jpg', width: 1200, height: 630, alt: pageTitle('/', lang) },
    },
  };
}
