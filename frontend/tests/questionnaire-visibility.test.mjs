// Which questions the user is shown while filling in a questionnaire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bandScore, isQuestionVisible, nextVisibleIdx, prevVisibleIdx } from '../lib/questionnaire-visibility.ts';

const BANDS = [
  { range: '≥90%', min: 90, max: null, score: 6 }, { range: '30–89%', min: 30, max: null, score: 2 },
  { range: '<30%', min: null, max: null, score: 0 },
];
const yesNo = (id) => [{ id: id * 10 + 1, score: 1 }, { id: id * 10, score: 0 }];
const q = (id, o = {}) => ({ id, question_type: 'single', criterion_code: 'G1', layer: 'P', choices: yesNo(id), ...o });
const followUp = (id, parent, o = {}) => q(id, { layer: 'CONDITIONAL', conditional_on_question: parent, conditional_on_min_score: 1, ...o });
const given = (o = {}) => ({ choices: {}, numbers: {}, na: {}, ...o });

test('bandScore takes the first band a number falls in', () => {
  assert.deepEqual([95, 90, 89.99, 30, 29, 0].map((n) => bandScore(BANDS, n)), [6, 6, 2, 2, 0, 0]);
  assert.deepEqual([null, undefined].map((n) => bandScore(BANDS, n)), [0, 0]);
  const open = [{ max: 5, max_inclusive: false, score: 6 }, { max: 10, score: 4 }, { min: null, max: null, score: 1 }];
  assert.deepEqual([4.9, 5, 10, 11].map((n) => bandScore(open, n)), [6, 4, 4, 1]);
  assert.equal(bandScore(null, 3), 0);
});

test('a follow-up of a number question appears once the number scores', () => {
  const qs = [q(1, { question_type: 'numerical', choices: [], numerical_thresholds: BANDS }), followUp(2, 1), q(3)];
  const shown = (o) => isQuestionVisible(qs[1], given(o), qs);
  assert.equal(shown(), false);
  assert.equal(shown({ numbers: { 1: null } }), false);
  assert.equal(shown({ numbers: { 1: 12 } }), false);
  assert.equal(shown({ numbers: { 1: 30 } }), true);
  assert.equal(shown({ numbers: { 1: 30 }, na: { 1: true } }), false);
  assert.equal(nextVisibleIdx(0, qs, given({ numbers: { 1: 12 } })), 2);
  assert.equal(nextVisibleIdx(0, qs, given({ numbers: { 1: 30 } })), 1);
  assert.equal(prevVisibleIdx(2, qs, given({ numbers: { 1: 12 } })), 0);
});

test('a follow-up of a choice question appears for an option that scores', () => {
  const qs = [q(1), followUp(2, 1)];
  assert.equal(isQuestionVisible(qs[1], given({ choices: { 1: [11] } }), qs), true);
  assert.equal(isQuestionVisible(qs[1], given({ choices: { 1: [10] } }), qs), false);
  assert.equal(nextVisibleIdx(0, qs, given({ choices: { 1: [10] } })), 2, 'nothing left');
});

test('a gate answered "No" hides the rest of its criterion only', () => {
  const qs = [q(1, { is_gate: true, layer: 'GATE' }), q(2), q(3, { criterion_code: 'G2' })];
  const visible = (o) => qs.filter((x) => isQuestionVisible(x, given(o), qs)).map((x) => x.id);
  assert.deepEqual(visible(), [1, 2, 3]);
  assert.deepEqual(visible({ choices: { 1: [10] } }), [1, 3]);
  assert.deepEqual(visible({ choices: { 1: [11] } }), [1, 2, 3]);
});

test('every follow-up of the shipped questionnaires can be reached', () => {
  const rows = JSON.parse(readFileSync(new URL('../../sustindex-/data/fixtures/questionnaire_v5.json', import.meta.url), 'utf8'));
  const choices = new Map();
  for (const r of rows.filter((x) => x.model === 'questionnaire.choice')) {
    const list = choices.get(r.fields.question) ?? [];
    list.push({ id: r.pk, score: r.fields.score > 0 ? 1 : 0 });   // users get 0 / 1, not the points
    choices.set(r.fields.question, list);
  }
  const qs = rows.filter((r) => r.model === 'questionnaire.question').map((r) => ({ id: r.pk, ...r.fields, choices: choices.get(r.pk) ?? [] }));
  const best = given();
  for (const x of qs) {
    if (x.question_type === 'numerical') {
      const top = (x.numerical_thresholds ?? []).reduce((a, b) => (b.score > a.score ? b : a), { score: -1 });
      best.numbers[x.id] = top.min ?? top.max ?? 0;
    } else best.choices[x.id] = x.choices.filter((c) => c.score > 0).slice(0, 1).map((c) => c.id);
  }
  const followUps = qs.filter((x) => x.conditional_on_question);
  assert.ok(followUps.length > 40);
  assert.deepEqual(followUps.filter((x) => !isQuestionVisible(x, best, qs)).map((x) => x.id), []);
});
