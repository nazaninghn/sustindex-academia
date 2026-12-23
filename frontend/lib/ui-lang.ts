/* The language the site starts in. Plain TypeScript with no imports, so Node's test runner can execute it directly
 * (tests/ui-lang.test.mjs).
 */

export type UiLang = 'en' | 'tr';

const KEY = 'sx_lang';

/** The language chosen on the site; before that, the first one of the browser's languages the site has. */
export function startLang(chosen: string | null | undefined, browser: readonly string[]): UiLang {
  if (chosen === 'en' || chosen === 'tr') return chosen;
  for (const tag of browser) {
    const code = tag.toLowerCase().split('-')[0];
    if (code === 'en' || code === 'tr') return code;
  }
  return 'en';
}

/** startLang() for this browser. English on the server, where neither is known. */
export function currentLang(): UiLang {
  if (typeof window === 'undefined') return 'en';
  let chosen: string | null = null;
  try { chosen = localStorage.getItem(KEY); } catch { /* storage is closed, e.g. in a private window */ }
  return startLang(chosen, navigator.languages ?? [navigator.language]);
}

export function rememberLang(lang: UiLang): void {
  try { localStorage.setItem(KEY, lang); } catch { /* as above */ }
}
