/* The addresses of the public pages. Search engines get one address per language: / and /about are English,
 * /tr and /tr/about the same pages in Turkish. All other pages have one address and follow the choice of the user.
 *
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/site-paths.test.mjs).
 */

type Lang = 'en' | 'tr';

/** The pages with an address of their own in Turkish. Each one needs a page.tsx under app/tr. */
export const TWO_LANGUAGE_PAGES: readonly string[] = ['/', '/about'];

/** The pages a visitor can read without an account. */
export const PUBLIC_PAGES: readonly string[] = [...TWO_LANGUAGE_PAGES, '/register', '/login'];

/** The address without the language: /tr/about is /about. Any other one stays as it is, /tr/xyz too. */
export function plainPath(path: string): string {
  const rest = path === '/tr' ? '/' : path.startsWith('/tr/') ? path.slice(3) : path;
  return TWO_LANGUAGE_PAGES.includes(rest) ? rest : path;
}

export function isTurkishAddress(path: string): boolean {
  return plainPath(path) !== path;
}

export function hasTwoLanguages(path: string): boolean {
  return TWO_LANGUAGE_PAGES.includes(plainPath(path));
}

/** The address of a page in a language: /#methodology is /tr#methodology in Turkish. */
export function addressIn(lang: Lang, href: string): string {
  const [, path, rest] = /^([^?#]*)([^]*)$/.exec(href)!;
  if (!hasTwoLanguages(path)) return href;
  const plain = plainPath(path);
  return (lang === 'en' ? plain : plain === '/' ? '/tr' : `/tr${plain}`) + rest;
}
