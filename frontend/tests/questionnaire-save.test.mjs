// What is sent for a question, and when the questionnaire has to save before it moves on. An answer
// given before "Önceki" was pressed used to disappear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerKey, answerKind, answerToSave, isAnswer, isUnsaved } from '../lib/questionnaire-save.ts';

const SINGLE = { id: 1, question_type: 'single', choices: [{}, {}] };
const MULTI  = { id: 2, question_type: 'multi', choices: [{}, {}, {}] };
const NUMBER = { id: 3, question_type: 'numerical', choices: [], numerical_min: '0', numerical_max: '100' };
const TEXT   = { id: 4, question_type: 'text', choices: [] };
const YES_NO = { id: 5, question_type: 'binary', choices: [{}, {}] };
const entries = (e = {}) => ({ choices: {}, notes: {}, texts: {}, numbers: {}, na: {}, ...e });
const saved = (q, e) => ({ [q.id]: answerKey(answerToSave(q, e)) });

test('nothing entered: nothing to send and nothing to lose', () => {
  for (const q of [SINGLE, MULTI, NUMBER, TEXT, YES_NO]) {
    assert.equal(answerToSave(q, entries()), null);
    assert.equal(isUnsaved(q, entries(), {}), false);
  }
});

test('every kind of answer is unsaved until the server has it', () => {
  const cases = [
    [SINGLE, { choices: { 1: [11] } }, { choice: 11 }],
    [YES_NO, { choices: { 5: [51] } }, { choice: 51 }],
    [MULTI,  { choices: { 2: [21, 23] } }, { choice: null, choices: [21, 23] }],
    [NUMBER, { numbers: { 3: '12,5' } }, { number: '12.5' }],
    [TEXT,   { texts: { 4: 'Rapor' } }, { text: 'Rapor' }],
    [SINGLE, { na: { 1: true } }, { notApplicable: true, choice: null }],   // was not saved when jumping to a question
    [SINGLE, { notes: { 1: 'Bakılacak' } }, { notes: 'Bakılacak', choice: null }],
  ];
  for (const [q, given, expected] of cases) {
    const e = entries(given), answer = answerToSave(q, e);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(answer[key], value);
    assert.equal(isUnsaved(q, e, {}), true);
    assert.equal(isUnsaved(q, e, saved(q, e)), false);
  }
});

test('a changed answer is unsaved again', () => {
  const before = saved(SINGLE, entries({ choices: { 1: [11] } }));
  assert.equal(isUnsaved(SINGLE, entries({ choices: { 1: [12] } }), before), true);
  assert.equal(isUnsaved(SINGLE, entries({ choices: { 1: [11] }, notes: { 1: 'x' } }), before), true);
  assert.equal(isUnsaved(SINGLE, entries({ na: { 1: true } }), before), true);
  // The order in which the options were clicked is not a change.
  const several = saved(MULTI, entries({ choices: { 2: [21, 23] } }));
  assert.equal(isUnsaved(MULTI, entries({ choices: { 2: [23, 21] } }), several), false);
  assert.equal(isUnsaved(MULTI, entries({ choices: { 2: [23] } }), several), true);
});

test('a number that is not possible is not sent', () => {
  for (const raw of ['abc', '-5', '500', '']) assert.equal(answerToSave(NUMBER, entries({ numbers: { 3: raw } })), null);
  assert.equal(answerToSave(NUMBER, entries({ numbers: { 3: '-5' }, notes: { 3: 'not' } })).number, undefined);
});

test('a note alone leaves the question open for the next visit', () => {
  const open = (q, e) => !isAnswer(q, answerToSave(q, entries(e)));
  assert.equal(open(SINGLE, { notes: { 1: 'Bakılacak' } }), true);
  assert.equal(open(NUMBER, { numbers: { 3: '-5' }, notes: { 3: 'not' } }), true);
  assert.equal(open(SINGLE, { choices: { 1: [11] } }), false);
  assert.equal(open(MULTI, { choices: { 2: [21] } }), false);
  assert.equal(open(NUMBER, { numbers: { 3: '0' } }), false);
  assert.equal(open(TEXT, { texts: { 4: 'Rapor' } }), false);
  assert.equal(open(SINGLE, { na: { 1: true } }), false);
  assert.equal(open({ id: 6, question_type: 'binary', choices: [] }, {}), false);   // nothing to fill in
});

test('the kind of a question', () => {
  assert.deepEqual(answerKind(SINGLE), { isNumerical: false, isBinary: false, isText: false, hasChoices: true });
  assert.equal(answerKind({ id: 7, question_type: 'single', choices: [] }).isText, true);
  assert.deepEqual(answerKind(undefined), { isNumerical: false, isBinary: false, isText: false, hasChoices: false });
});
