/* Texts about a course that depend on what the admin filled in.
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/course-info.test.mjs).
 */

/** The translation key of a course level ('beg' | 'int' | 'adv'). The API's `level_display` is always English. */
export function levelKey(level: string): string {
  return level === 'beg' || level === 'int' ? `courses_level_${level}` : 'courses_level_adv';
}

/** The duration is free text: "4" gets a unit, "4 saat" is shown as it is, and an empty one is not shown (null). */
export function courseDuration(value: string | null | undefined, lang: string): { value: string; unit: string } | null {
  const text = (value ?? '').trim();
  if (!text) return null;
  return { value: text, unit: /^\d[\d.,\s–-]*$/.test(text) ? (lang === 'tr' ? 'sa' : 'h') : '' };
}
