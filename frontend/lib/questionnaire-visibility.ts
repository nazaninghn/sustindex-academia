/* Which questions the user sees, and the order they are visited in.
 *
 * Pure functions (no React, no I/O) behind the question screen. The backend
 * counts the shown questions with the same rule: sustindex-/questionnaire/visibility.py.
 * Covered by tests/questionnaire-visibility.test.mjs.
 */

import { withinLimits, type NumberLimits } from './questionnaire-answers.ts';

export interface ScoreBand {
  min?: number | null;
  max?: number | null;
  min_inclusive?: boolean;
  max_inclusive?: boolean;
  score?: number;
}

export interface FlowQuestion extends NumberLimits {
  id: number;
  question_type?: string;
  criterion_code?: string;
  layer?: string;
  is_gate?: boolean;
  /** `opens_follow_up` is missing from an older backend, where every option opens it. */
  choices: { id: number; score: number; opens_follow_up?: boolean }[];
  numerical_thresholds?: ScoreBand[] | null;
  conditional_on_question?: number | null;
  conditional_on_min_score?: number;
  conditional_on_min_value?: string | number | null;
}

/** What the user has entered so far, by question id. */
export interface GivenAnswers {
  choices: Record<number, number[]>;
  /** Typed numbers as they are saved; null when the text is not a number. */
  numbers: Record<number, number | null>;
  na: Record<number, boolean>;
}

/** Points of a number: the first band it falls in (score_numerical in thresholds.py). */
export function bandScore(bands: ScoreBand[] | null | undefined, value: number | null | undefined): number {
  if (value == null) return 0;
  const band = (bands ?? []).find(({ min, max, min_inclusive, max_inclusive }) =>
    (min == null || value > min || (value === min && min_inclusive !== false)) &&
    (max == null || value < max || (value === max && max_inclusive !== false)));
  return band?.score ?? 0;
}

const isGate = (q: FlowQuestion) => !!q.is_gate || q.layer === 'GATE';

/**
 * Whether the answer to `parent` calls for the follow-up question `q`.
 *
 * `conditional_on_min_value` compares the number that was entered. Otherwise the
 * score counts: that of the number, or that of the best selected option that opens
 * follow-ups. A minimum score of 0 means "in every case".
 */
function applies(q: FlowQuestion, parent: FlowQuestion, given: GivenAnswers): boolean {
  const minScore = q.conditional_on_min_score ?? 1;
  const minValue = q.conditional_on_min_value ?? null;
  if (minValue === null && minScore === 0) return true;
  if (given.na[parent.id]) return false;
  const typed = given.numbers[parent.id] ?? null;
  const value = typed !== null && withinLimits(typed, parent) ? typed : null;
  if (minValue !== null) return value !== null && value >= Number(minValue);
  if (parent.question_type === 'numerical') return bandScore(parent.numerical_thresholds, value) >= minScore;
  const selected = given.choices[parent.id] ?? [];
  const opening = parent.choices.filter((c) => selected.includes(c.id) && c.opens_follow_up !== false);
  return Math.max(0, ...opening.map((c) => c.score)) >= minScore;
}

/** The gate was answered with the option that scores 0 ("No"), or marked N/A. */
function gateClosed(gate: FlowQuestion, given: GivenAnswers): boolean {
  if (given.na[gate.id]) return true;
  const selected = given.choices[gate.id] ?? [];
  return gate.choices.find((c) => selected.includes(c.id))?.score === 0;
}

/**
 * A question is hidden when
 *  1. it depends on another question (a follow-up, or G11 on its gate) whose
 *     answer does not call for it; or
 *  2. the gate question of its criterion was answered "No" or "not applicable".
 */
export function isQuestionVisible(q: FlowQuestion, given: GivenAnswers, questions: readonly FlowQuestion[]): boolean {
  if (q.conditional_on_question != null) {
    const parent = questions.find((x) => x.id === q.conditional_on_question);
    if (parent && !applies(q, parent, given)) return false;
  }
  if (q.criterion_code && !isGate(q)) {
    const gate = questions.find((x) => x.criterion_code === q.criterion_code && isGate(x));
    if (gate && gateClosed(gate, given)) return false;
  }
  return true;
}

/** Index of the next visible question; `questions.length` when there is none left. */
export function nextVisibleIdx(currentIdx: number, questions: readonly FlowQuestion[], given: GivenAnswers): number {
  let next = currentIdx + 1;
  while (next < questions.length && !isQuestionVisible(questions[next], given, questions)) next++;
  return Math.min(next, questions.length);
}

/** Index of the previous visible question, or 0. */
export function prevVisibleIdx(currentIdx: number, questions: readonly FlowQuestion[], given: GivenAnswers): number {
  let prev = currentIdx - 1;
  while (prev > 0 && !isQuestionVisible(questions[prev], given, questions)) prev--;
  return Math.max(0, prev);
}
