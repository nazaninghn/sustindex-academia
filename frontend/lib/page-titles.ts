/* What the site calls itself: the text search engines and link previews show, and the name of each
 * page in the browser tab. Only what the site really does belongs here.
 *
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/site-claims.test.mjs).
 */

export const SITE_TITLE = {
  en: 'Sustindex — Sustainability Performance Assessment',
  tr: 'Sustindex — Sürdürülebilirlik Performans Değerlendirmesi',
};

/** What a search result says under the name of a page. Longer than about 160 letters is cut off there. */
export const PAGE_DESCRIPTIONS = {
  '/': {
    en: "Measure your organization's sustainability performance: a questionnaire based on the GRI Standards, "
      + 'ESG scores and a report with recommendations.',
    tr: 'Kuruluşunuzun sürdürülebilirlik performansını ölçün: GRI Standartlarına dayalı anket, ESG puanları ve '
      + 'öneriler içeren bir rapor.',
  },
  '/about': {
    en: 'Sustindex is the ESG assessment platform from Academia Consulting: our story, our mission, what we offer '
      + 'and how the assessment works.',
    tr: "Sustindex, Academia Danışmanlık'ın ESG değerlendirme platformudur: hikâyemiz, misyonumuz, sunduklarımız ve "
      + 'değerlendirmenin nasıl işlediği.',
  },
  '/register': {
    en: 'Create a free Sustindex account and start the sustainability assessment of your organization. No card needed.',
    tr: 'Ücretsiz Sustindex hesabınızı oluşturun ve kuruluşunuzun sürdürülebilirlik değerlendirmesine başlayın. '
      + 'Kart gerekmez.',
  },
  '/login': {
    en: 'Sign in to Sustindex to continue your sustainability assessments and see your reports and action plan.',
    tr: 'Sürdürülebilirlik değerlendirmelerinize devam etmek, raporlarınızı ve eylem planınızı görmek için '
      + "Sustindex'e giriş yapın.",
  },
};

export type DescribedPage = keyof typeof PAGE_DESCRIPTIONS;

/** For the pages without a description of their own. */
export const SITE_DESCRIPTION = PAGE_DESCRIPTIONS['/'].en;

/** What a chat or social network shows for a link to the site. In English like the page the server sends. */
export const LINK_PREVIEW = {
  type: 'website',
  siteName: 'Sustindex',
  title: SITE_TITLE.en,
  description: SITE_DESCRIPTION,
  locale: 'en_US',
  alternateLocale: 'tr_TR',
};

/** Name of each page, longest path first where one contains the other. Same words as in the menu. */
export const PAGE_NAMES: readonly (readonly [path: string, en: string, tr: string])[] = [
  ['/about',            'About',                'Hakkımızda'],
  ['/login',            'Sign in',              'Giriş yap'],
  ['/register',         'Create account',       'Hesap oluştur'],
  ['/forgot-password',  'Reset password',       'Şifre sıfırlama'],
  ['/reset-password',   'New password',         'Yeni şifre'],
  ['/dashboard',        'Overview',             'Genel bakış'],
  ['/surveys',          'Surveys',              'Anketler'],
  ['/questionnaire',    'Assessment',           'Değerlendirme'],
  ['/results/combined', 'Combined GRI report',  'Birleşik GRI raporu'],
  ['/results',          'Assessment report',    'Değerlendirme raporu'],
  ['/history',          'History',              'Geçmiş'],
  ['/compare',          'Compare cycles',       'Dönem karşılaştırma'],
  ['/documents',        'Documents',            'Belgeler'],
  ['/action-plan',      'Action plan',          'Eylem planı'],
  ['/courses',          'Courses',              'Kurslar'],
  ['/profile',          'Profile',              'Profil'],
  ['/admin',            'Administration',       'Yönetim'],
];

/** Title of the browser tab for a path. */
export function pageTitle(path: string | null | undefined, lang: 'en' | 'tr'): string {
  const page = PAGE_NAMES.find(([prefix]) => path === prefix || path?.startsWith(prefix + '/'));
  return page ? `${lang === 'tr' ? page[2] : page[1]} · Sustindex` : SITE_TITLE[lang];
}
