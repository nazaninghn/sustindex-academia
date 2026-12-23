/* What has to be sent to the server for a question, and whether that has been done.
 *
 * Pure functions (no React, no I/O). useQuestionnaire asks them before it shows another question,
 * leaves the questionnaire or lets the tab be closed, so that no answer disappears without a word.
 * Covered by tests/questionnaire-save.test.mjs.
 */
// Relative path with extension, so that Node's test runner can load this file directly.
import { acceptedNumber, isMultiSelect, type NumberLimits, type SelectableQuestion } from './questionnaire-answers.ts';

export interface SavableQuestion extends SelectableQuestion, NumberLimits {
  id: number;
  choices?: readonly unknown[];
}

/** Everything entered so far, keyed by question id. */
export interface Entries {
  choices: Record<number, number[]>;
  notes:   Record<number, string>;
  texts:   Record<number, string>;
  numbers: Record<number, string>;
  na:      Record<number, boolean>;
}

export interface AnswerToSave {
  choice:        number | null;
  choices?:      number[];
  notes:         string;
  text:          string;
  notApplicable: boolean;
  number?:       string;
}

/** How a question is answered. */
export function answerKind(q: SavableQuestion | null | undefined) {
  const isNumerical = q?.question_type === 'numerical';
  const isBinary    = q?.question_type === 'binary';
  const isText      = q?.question_type === 'text' || (!isNumerical && !isBinary && q?.choices?.length === 0);
  return { isNumerical, isBinary, isText, hasChoices: (q?.choices?.length ?? 0) > 0 && !isText && !isNumerical };
}

/** The answer to send for a question, or null when nothing (or no possible number) has been entered. */
export function answerToSave(q: SavableQuestion, entries: Entries): AnswerToSave | null {
  const { isNumerical, hasChoices } = answerKind(q);
  const picked = entries.choices[q.id] ?? [];
  const base   = { choice: null, notes: entries.notes[q.id] ?? '', text: entries.texts[q.id] ?? '', notApplicable: false };

  if (entries.na[q.id]) return { ...base, notApplicable: true };
  const number = isNumerical ? acceptedNumber(entries.numbers[q.id] ?? '', q) : null;
  if (number !== null) return { ...base, number };
  if (hasChoices && picked.length > 0) {
    return isMultiSelect(q) ? { ...base, choices: picked } : { ...base, choice: picked[0] };
  }
  return base.text.trim() || base.notes.trim() ? base : null;
}

/** Whether a stored record answers the question. A note alone does not: the question is still open. */
export function isAnswer(q: SavableQuestion, answer: AnswerToSave | null): boolean {
  const { isNumerical, isText, hasChoices } = answerKind(q);
  if (!hasChoices && !isText && !isNumerical) return true;   // there is nothing to fill in
  return !!answer && (answer.notApplicable || answer.choice !== null || !!answer.choices?.length
    || answer.number !== undefined || answer.text.trim().length > 0);
}

/** Same key, same answer: compared with the key of what the server has. '' when there is nothing to save. */
export function answerKey(answer: AnswerToSave | null): string {
  if (!answer) return '';
  const { choice, choices, notes, text, notApplicable, number } = answer;
  return JSON.stringify([choice, choices ? [...choices].sort((a, b) => a - b) : null, notes, text, notApplicable, number ?? null]);
}

/** Entered, but not (or not in this form) on the server. `saved` holds the key last stored for each question. */
export function isUnsaved(q: SavableQuestion, entries: Entries, saved: Record<number, string>): boolean {
  const key = answerKey(answerToSave(q, entries));
  return key !== '' && key !== (saved[q.id] ?? '');
}
