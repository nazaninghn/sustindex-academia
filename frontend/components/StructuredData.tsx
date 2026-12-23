import { PAGE_DESCRIPTIONS } from '@/lib/page-titles';
import { SITE_URL } from '@/lib/site-url';

/** Who runs the site, in the form search engines read (schema.org). The same facts as in the footer and on /about. */
export default function StructuredData({ lang }: { lang: 'en' | 'tr' }) {
  const organization = `${SITE_URL}/#organization`;
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organization,
        name: 'Sustindex',
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/apple-icon.png`,
        email: 'info@sustindex.com',
        telephone: '+90 212 613 58 80',
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Bilişim Vadisi',
          addressLocality: 'Sarıyer',
          addressRegion: 'İstanbul',
          addressCountry: 'TR',
        },
        parentOrganization: {
          '@type': 'Organization',
          name: lang === 'tr' ? 'Academia Danışmanlık' : 'Academia Consulting',
          url: 'https://academiadanismanlik.com',
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: 'Sustindex',
        url: `${SITE_URL}/`,
        description: PAGE_DESCRIPTIONS['/'][lang],
        inLanguage: ['en', 'tr'],
        publisher: { '@id': organization },
      },
    ],
  };
  return (
    <script type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
  );
}
