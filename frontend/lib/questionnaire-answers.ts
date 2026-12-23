/* Questionnaire answer helpers.
 *
 * Pure functions (no React, no I/O) behind the question screen: how a
 * selection changes when an option is clicked, how a typed number is read,
 * which text of a translatable row is shown, whether a Yes/No option is
 * the "yes" one, and which GRI phase a question belongs to. Covered by tests/questionnaire-answers.test.mjs.
 */

export interface SelectableQuestion {
  allow_multiple?: boolean;
  question_type?: string;
}

export interface TranslatableText {
  text?: string;
  text_tr?: string;
  text_en?: string;
}

export interface CategoryNames {
  category_name?: string | null;
  category_name_en?: string | null;
}

/**
 * GRI phases, found by a pattern in the question's category name.
 * Display labels depend on the language and are built in useQuestionnaire.
 */
export const GRI_PHASE_DEFS = [
  { match: 'Foundation',          num: 1 as const },
  { match: 'General Disclosures', num: 2 as const },
  { match: 'Material Topics',     num: 3 as const },
  { match: 'Sector',              num: 4 as const },
] as const;

/** Category name to match phases and GRI references against.  The API
 *  returns `category_name` in the UI language ("GRI Sektörü: …" in Turkish),
 *  so the English name, which is the same in both languages, comes first. */
export function phaseMatchName(q: CategoryNames | null | undefined): string {
  return (q && (q.category_name_en || q.category_name)) || '';
}

/** The GRI phase a question belongs to, or undefined when it is in none. */
export function griPhaseOf(q: CategoryNames | null | undefined) {
  const name = phaseMatchName(q);
  return GRI_PHASE_DEFS.find(({ match }) => name.includes(match));
}

/** A question accepts several options when it is flagged `allow_multiple`
 *  or typed `multi` (some rows only carry one of the two). */
export function isMultiSelect(q: SelectableQuestion | null | undefined): boolean {
  return !!q && (q.allow_multiple === true || q.question_type === 'multi');
}

/** Whether N/A is offered: not at a gate whose "No" scores 0. An older backend does not say. */
export function allowsNotApplicable(q: { allow_not_applicable?: boolean } | null | undefined): boolean {
  return q?.allow_not_applicable !== false;
}

interface GateQuestion {
  id?: number;
  criterion_code?: string;
  allow_not_applicable?: boolean;
  gate_no_effect?: string;
  conditional_on_question?: number | null;
}

/** The line above a gate question: what "No" does to the points, and in which criteria
 *  (G11 has no gate of its own, its questions hang on the gate of G10). */
export function gateNote(q: GateQuestion, questions: GateQuestion[], lang: string): string {
  const tr = lang === 'tr';
  const others = questions
    .filter((x) => x.conditional_on_question === q.id && x.criterion_code && x.criterion_code !== q.criterion_code)
    .map((x) => x.criterion_code as string);
  const codes = q.criterion_code ? Array.from(new Set([q.criterion_code, ...others])) : [];
  const several = codes.length > 1;
  const names = `${codes.slice(0, -1).join(', ')} ${tr ? 've' : 'and'} ${codes[codes.length - 1]}`;
  const effect = q.gate_no_effect ?? (allowsNotApplicable(q) ? 'skip' : 'zero');   // an older backend does not say
  if (effect === 'skip') {
    return tr ? `Kapı sorusu — Hayır cevabı ${several ? `${names} kriterlerini` : 'bu kriteri'} atlar`
              : `Gate question — No answer skips ${several ? `criteria ${names}` : 'this criterion'}`;
  }
  return tr ? `Kapı sorusu — Hayır cevabında ${several ? `${names} kriterleri` : 'bu kriter'} ${effect === 'full' ? 'tam' : '0'} puan alır`
            : `Gate question — answering No gives ${several ? `criteria ${names}` : 'this criterion'} ${effect === 'full' ? 'full' : '0'} points`;
}

/* "Hiçbiri" / "None" / "Politika yok" in a multi-select list means "none of
 * the above": it cannot be combined with the other options. */
const EXCLUSIVE_RE = /^\s*(hiçbiri|hicbiri|none|politika yok|no policy)(?![\p{L}\p{N}])/iu;

export function isExclusiveChoice(choice: TranslatableText): boolean {
  return [choice.text_tr, choice.text_en, choice.text].some(
    (t) => typeof t === 'string' && EXCLUSIVE_RE.test(t),
  );
}

/**
 * Selection after clicking `choiceId`.
 *  - single choice: the clicked option replaces the selection;
 *  - multi-select: the clicked option is toggled; picking a "none of the
 *    above" option clears the others, and picking any other option clears
 *    "none of the above".
 */
export function toggleSelection(
  current: readonly number[],
  choiceId: number,
  multi: boolean,
  exclusiveIds: readonly number[] = [],
): number[] {
  if (!multi) return [choiceId];
  if (current.includes(choiceId)) return current.filter((c) => c !== choiceId);
  if (exclusiveIds.includes(choiceId)) return [choiceId];
  return [...current.filter((c) => !exclusiveIds.includes(c)), choiceId];
}

/**
 * Read a number typed by the user, or null when it is not a number.
 * Accepts a decimal comma ("12,5"), Turkish/English thousands separators
 * ("1.234,5", "1,234.5"), spaces and a trailing or leading percent sign.
 */
export function parseNumberInput(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  let s = String(raw).replace(/[\s\u00a0\u202f]/g, '').replace(/^%|%$/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    // the separator that comes last is the decimal one
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    s = s.split(thousands).join('').replace(decimal, '.');
  } else if (lastComma !== -1) {
    s = (s.match(/,/g) || []).length > 1 ? s.split(',').join('') : s.replace(',', '.');
  } else if ((s.match(/\./g) || []).length > 1) {
    s = s.split('.').join('');
  }
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** The value sent to the API: dot decimal, at most 2 decimals (the server
 *  stores 2), or null when the input is not a number. */
export function normaliseNumberInput(raw: string | null | undefined): string | null {
  const n = parseNumberInput(raw);
  if (n === null) return null;
  return String(Math.round(n * 100) / 100);
}

/** Which numbers are possible for a question; empty = no limit (or an older backend). */
export interface NumberLimits {
  numerical_min?: string | number | null;
  numerical_max?: string | number | null;
}

const limit = (value: string | number | null | undefined): number | null =>
  value == null || value === '' ? null : Number(value);

/** A share of 500% or -5 data breaches is a typing mistake (within_limits in thresholds.py). */
export function withinLimits(value: number, q: NumberLimits): boolean {
  const min = limit(q.numerical_min);
  const max = limit(q.numerical_max);
  return (min === null || value >= min) && (max === null || value <= max);
}

/** The value sent to the API, or null when the input is no number or not a possible one for `q`. */
export function acceptedNumber(raw: string | null | undefined, q: NumberLimits): string | null {
  const value = normaliseNumberInput(raw);
  return value !== null && withinLimits(Number(value), q) ? value : null;
}

/** Why a typed number cannot be used, or '' when it can (or nothing was typed). */
export function numberProblem(raw: string | null | undefined, q: NumberLimits, lang: string): string {
  if (!String(raw ?? '').trim() || acceptedNumber(raw, q) !== null) return '';
  const tr = lang === 'tr';
  if (normaliseNumberInput(raw) === null) {
    return tr ? 'Yalnızca sayı girin (örnek: 45 veya 12,5).' : 'Enter a number only (e.g. 45 or 12.5).';
  }
  const min = limit(q.numerical_min);
  const max = limit(q.numerical_max);
  if (min !== null && max !== null) {
    return tr ? `Bu soruda sayı ${min} ile ${max} arasında olmalıdır.` : `The number must be between ${min} and ${max}.`;
  }
  if (min !== null) return tr ? `Bu soruda sayı en az ${min} olmalıdır.` : `The number must be at least ${min}.`;
  return tr ? `Bu soruda sayı en fazla ${max} olmalıdır.` : `The number must be at most ${max}.`;
}

/* Legacy rows stored both languages in one field: "Evet / Yes",
 * "Hayır / No", "Kısmen / Partially".  Only such pairs are split; a " / "
 * inside one language ("CEO / çalışan ücret oranı", "Hayır / Uygulanamaz")
 * is part of the text and must be shown in full. */
const EN_ANSWER_RE = /^(yes|no|partially|partly|unknown|not applicable|n\/a|none|planned|in progress)\b/i;

export function splitBilingual(raw: string, lang: string): string {
  if (!raw) return raw;
  const parts = raw.split(' / ');
  if (parts.length !== 2) return raw;
  const tr = parts[0].trim();
  const en = parts[1].trim();
  if (!tr || !en || !EN_ANSWER_RE.test(en) || EN_ANSWER_RE.test(tr)) return raw;
  return lang === 'en' ? en : tr;
}

/** Text of a translatable row in `lang`, falling back to the main text. */
export function localText(obj: TranslatableText, lang: string): string {
  if (lang === 'tr' && obj.text_tr) return splitBilingual(obj.text_tr, 'tr');
  if (lang === 'en' && obj.text_en) return splitBilingual(obj.text_en, 'en');
  return splitBilingual(obj.text || '', lang);
}

/** Whether a Yes/No option is the "yes" side, read from its label
 *  ("Evet — …", "Hayır / Uygulanamaz"), then from its score. */
export function isYesChoice(label: string, score: number): boolean {
  const t = (label || '').trim().toLocaleLowerCase('tr');
  if (/^(evet|yes)(?![\p{L}])/u.test(t)) return true;
  if (/^(hayır|hayir|no|uygulanamaz)(?![\p{L}])/u.test(t)) return false;
  return score > 0;
}
