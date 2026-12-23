/* What the site calls itself: the text search engines and link previews show, and the name of each
 * page in the browser tab. Only what the site really does belongs here.
 *
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/site-claims.test.mjs).
 */

export const SITE_TITLE = {
  en: 'Sustindex — Sustainability Performance Assessment',
  tr: 'Sustindex — Sürdürülebilirlik Performans Değerlendirmesi',
};

export const SITE_DESCRIPTION =
  'Measure the sustainability performance of your organization: answer a questionnaire based on the GRI Standards, '
  + 'see your environmental, social, governance and economic scores, and get a report with recommendations.';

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
