/* Dates are written in the language of the site, not in that of the browser ("12/23/2026" on a Turkish page).
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/dates.test.mjs).
 */

/** "23 Ara 2026" / "23 Dec 2026"; '' for a missing or wrong date. Also the name of a cycle the user leaves unnamed. */
export function fullDate(date: string | number | Date | null | undefined, lang: string): string {
  const day = new Date(date ?? NaN);
  if (Number.isNaN(day.getTime())) return '';
  return day.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
