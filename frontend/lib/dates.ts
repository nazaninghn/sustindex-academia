/* Dates are written in the language of the site, not in that of the browser ("12/23/2026" on a Turkish page).
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/dates.test.mjs).
 */

/** "23 Ara 2026" / "23 Dec 2026"; '' for a missing or wrong date. Also the name of a cycle the user leaves unnamed. */
export function fullDate(date: string | number | Date | null | undefined, lang: string): string {
  // A date without a time ("2026-12-23") is that day everywhere, not midnight in London.
  const day = new Date(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00` : date ?? NaN);
  if (Number.isNaN(day.getTime())) return '';
  return day.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Whether a due date ("2026-12-23") has passed: the whole day itself is still in time. */
export function isPast(dueDate: string | null | undefined, now: Date = new Date()): boolean {
  if (!dueDate) return false;
  const two = (n: number) => String(n).padStart(2, '0');
  return dueDate < `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
