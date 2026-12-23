// Answer handling on the question screen: multi-select, typed numbers,
// localised texts, Yes/No polarity and GRI phases. Inputs are test fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMultiSelect, isExclusiveChoice, toggleSelection, parseNumberInput,
  normaliseNumberInput, acceptedNumber, numberProblem, splitBilingual, localText, isYesChoice,
  phaseMatchName, griPhaseOf, allowsNotApplicable, gateNote,
} from '../lib/questionnaire-answers.ts';

test('a question typed multi is multi-select even when allow_multiple is false', () => {
  assert.equal(isMultiSelect({ question_type: 'multi', allow_multiple: false }), true);
  assert.equal(isMultiSelect({ question_type: 'single', allow_multiple: true }), true);
  assert.equal(isMultiSelect({ question_type: 'single', allow_multiple: false }), false);
  assert.equal(isMultiSelect(null), false);
});

test('N/A is offered unless the backend says the question has to be answered', () => {
  assert.equal(allowsNotApplicable({ allow_not_applicable: false }), false);
  assert.equal(allowsNotApplicable({ allow_not_applicable: true }), true);
  assert.equal(allowsNotApplicable({}), true, 'an older backend');
  assert.equal(allowsNotApplicable(undefined), true);
});

test('the gate line says what No does to the points', () => {
  const gate = (effect, more = {}) => ({ id: 1, criterion_code: 'G10', gate_no_effect: effect, ...more });
  assert.equal(gateNote(gate('zero'), [], 'tr'), 'Kapı sorusu — Hayır cevabında bu kriter 0 puan alır');
  assert.equal(gateNote(gate('full'), [], 'tr'), 'Kapı sorusu — Hayır cevabında bu kriter tam puan alır');
  assert.equal(gateNote(gate('full'), [], 'en'), 'Gate question — answering No gives this criterion full points');
  assert.equal(gateNote(gate('skip'), [], 'tr'), 'Kapı sorusu — Hayır cevabı bu kriteri atlar');
  assert.equal(gateNote(gate(undefined, { allow_not_applicable: false }), [], 'en'), 'Gate question — answering No gives this criterion 0 points', 'an older backend');
});

test('the gate line names the other criteria that hang on the gate', () => {
  const rows = [{ id: 2, criterion_code: 'G10', conditional_on_question: 1 }, { id: 3, criterion_code: 'G11', conditional_on_question: 1 },
    { id: 4, criterion_code: 'G11', conditional_on_question: 1 }, { id: 5, criterion_code: 'G12', conditional_on_question: 2 }];
  const gate = { id: 1, criterion_code: 'G10', gate_no_effect: 'zero' };
  assert.equal(gateNote(gate, rows, 'tr'), 'Kapı sorusu — Hayır cevabında G10 ve G11 kriterleri 0 puan alır');
  assert.equal(gateNote(gate, rows, 'en'), 'Gate question — answering No gives criteria G10 and G11 0 points');
});

test('multi-select keeps several options and toggles them off again', () => {
  let sel = [];
  sel = toggleSelection(sel, 1, true);
  sel = toggleSelection(sel, 2, true);
  sel = toggleSelection(sel, 3, true);
  assert.deepEqual(sel, [1, 2, 3]);
  assert.deepEqual(toggleSelection(sel, 2, true), [1, 3]);
});

test('single choice replaces the selection', () => {
  assert.deepEqual(toggleSelection([1], 2, false), [2]);
  assert.deepEqual(toggleSelection([], 5, false), [5]);
});

test('"Hiçbiri" / "None" cannot be combined with other options', () => {
  const none = 9;
  assert.deepEqual(toggleSelection([1, 2], none, true, [none]), [none]);
  assert.deepEqual(toggleSelection([none], 1, true, [none]), [1]);
  assert.equal(isExclusiveChoice({ text_tr: 'Hiçbiri', text_en: 'None' }), true);
  assert.equal(isExclusiveChoice({ text_tr: 'Politika yok' }), true);
  assert.equal(isExclusiveChoice({ text_tr: 'Hiçbir koşulda işçiye yansıtılmıyor' }), false);
  assert.equal(isExclusiveChoice({ text_en: 'Nonetheless reported' }), false);
});

test('typed numbers accept a decimal comma, thousands separators and %', () => {
  const cases = [
    ['45', 45], ['12,5', 12.5], ['12.5', 12.5], [' 0 ', 0], ['%30', 30], ['30 %', 30],
    ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['1.234.567', 1234567], ['-3,25', -3.25], [',5', 0.5],
  ];
  for (const [raw, expected] of cases) assert.equal(parseNumberInput(raw), expected, raw);
  for (const raw of ['', '   ', 'abc', '12a', '1,2,3.4.5', '--1', undefined, null]) {
    assert.equal(parseNumberInput(raw), null, String(raw));
  }
});

test('the API receives a dot decimal with at most 2 decimals', () => {
  assert.equal(normaliseNumberInput('12,5'), '12.5');
  assert.equal(normaliseNumberInput('0,125'), '0.13');
  assert.equal(normaliseNumberInput('100'), '100');
  assert.equal(normaliseNumberInput('yok'), null);
});

test('a " / " inside one language is not a language separator', () => {
  for (const text of ['Hayır / Uygulanamaz', 'Evet / Planlıyoruz', 'Evet / belirsiz',
    'CEO / çalışan ücret oranı nasıl açıklanıyor?', 'Müşteriler / son kullanıcılar', 'CSRD / ESRS',
    'Yes / We have a policy']) {
    assert.equal(splitBilingual(text, 'tr'), text);
    assert.equal(splitBilingual(text, 'en'), text);
  }
});

test('legacy "Evet / Yes" pairs are still split', () => {
  assert.equal(splitBilingual('Evet / Yes', 'tr'), 'Evet');
  assert.equal(splitBilingual('Evet / Yes', 'en'), 'Yes');
  assert.equal(splitBilingual('Kısmen / Partially', 'en'), 'Partially');
});

test('localText prefers the language field and keeps the full text', () => {
  const choice = { text: 'Hayır / Uygulanamaz', text_tr: 'Hayır / Uygulanamaz', text_en: '' };
  assert.equal(localText(choice, 'tr'), 'Hayır / Uygulanamaz');
  assert.equal(localText(choice, 'en'), 'Hayır / Uygulanamaz');
  assert.equal(localText({ text: 'X', text_tr: 'Evet', text_en: 'Yes' }, 'en'), 'Yes');
});

test('Yes/No polarity comes from the label, then the score', () => {
  assert.equal(isYesChoice('Evet — üçüncü taraf doğrulaması', 0), true);
  assert.equal(isYesChoice('Hayır', 1), false);
  assert.equal(isYesChoice('Hayır / Uygulanamaz', 0), false);
  assert.equal(isYesChoice('No — internal assessment only', 0), false);
  assert.equal(isYesChoice('Yes / We plan to', 1), true);
  assert.equal(isYesChoice('Kısmen', 1), true);
  assert.equal(isYesChoice('Kısmen', 0), false);
});

test('a sector question keeps its phase when the category name is Turkish', () => {
  const tr = { category_name: 'GRI Sektörü: Tarım & Gıda', category_name_en: 'GRI Sector: Agriculture & Food' };
  const en = { category_name: 'GRI Sector: Agriculture & Food', category_name_en: 'GRI Sector: Agriculture & Food' };
  assert.equal(phaseMatchName(tr), 'GRI Sector: Agriculture & Food');
  assert.equal(griPhaseOf(tr)?.num, 4);
  assert.equal(griPhaseOf(en)?.num, 4);
});

test('a core criterion is in no GRI phase in either language', () => {
  assert.equal(griPhaseOf({ category_name: 'Yönetim Kurulu Gözetimi ve Yönetişim', category_name_en: 'Board Oversight & Governance' }), undefined);
  assert.equal(griPhaseOf({ category_name: 'G1' }), undefined);
});

test('without an English name the localised name is matched', () => {
  assert.equal(griPhaseOf({ category_name: 'GRI 2: General Disclosures' })?.num, 2);
  assert.equal(phaseMatchName(null), '');
});

test('impossible numbers are not accepted, and the message names the limits', () => {
  const share = { numerical_min: '0.00', numerical_max: '100.00' };
  const count = { numerical_min: '0.00', numerical_max: null };
  const change = { numerical_min: null, numerical_max: '100.00' };
  for (const [raw, q, expected] of [
    ['0', share, '0'], ['%100', share, '100'], ['100,004', share, '100'], ['100,01', share, null], ['500', share, null], ['-1', share, null],
    ['-5', count, null], ['5000', count, '5000'], ['-250', change, '-250'], ['101', change, null], ['500', {}, '500'], ['yok', share, null], ['', share, null],
  ]) assert.equal(acceptedNumber(raw, q), expected, raw);
  assert.equal(numberProblem('500', share, 'tr'), 'Bu soruda sayı 0 ile 100 arasında olmalıdır.');
  assert.equal(numberProblem('-5', count, 'en'), 'The number must be at least 0.');
  assert.equal(numberProblem('101', change, 'tr'), 'Bu soruda sayı en fazla 100 olmalıdır.');
  assert.equal(numberProblem('abc', share, 'en'), 'Enter a number only (e.g. 45 or 12.5).');
  for (const fine of ['', '  ', '45', '12,5', null]) assert.equal(numberProblem(fine, share, 'tr'), '');
});
