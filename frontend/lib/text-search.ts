/**
 * The form in which texts are compared in the search boxes. toLowerCase() alone turns "İ" into two characters and
 * "I" into "i", so "iklim" did not find "İklim Politikası" and "ısı" did not find "ISI".
 * Accents are dropped as well: "yönetişim" finds a file called "yonetisim.pdf" and the other way round, and so do
 * file names from a Mac, which store "ş" as "s" plus a cedilla.
 */
export const searchKey = (text: string | null | undefined): string =>
  (text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').toLowerCase();

/** The same, but by the Turkish rules, where "ı" and "i" are two letters. */
const turkishKey = (text: string | null | undefined): string =>
  (text ?? '').normalize('NFC').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

type Texts = (string | null | undefined)[];

/**
 * Does any of the texts contain what was typed? An empty search matches everything.
 * names:     written by people (file names, period names), often without Turkish letters.
 * siteTexts: written by the site in proper Turkish. An "ı" that was typed only finds an "ı" there: otherwise "ısı"
 *            (heat) would find every question with a word ending in "-isi".
 */
export const matchesSearch = (query: string, names: Texts, siteTexts: Texts = []): boolean => {
  const needle = searchKey(query).trim();
  if (!needle || names.some((t) => searchKey(t).includes(needle))) return true;
  const exact = query.includes('ı') ? turkishKey(query).trim() : '';
  return siteTexts.some((t) => searchKey(t).includes(needle) && turkishKey(t).includes(exact));
};
