// Comparison of two cycles (lib/compare-cycles.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assessmentNames, compareCycles } from '../lib/compare-cycles.ts';
import { gradeOf } from '../lib/grades.ts';

const NAMES = { 18: 'Bolum 1: Yonetisim ve Strateji', 19: 'Bolum 2: Cevre Performansi', 20: 'Bolum 3: Sosyal Performans', 22: 'GRI Sector: Technology & IT', 23: 'GRI Sector: Energy' };
let id = 0;
const attempt = (survey, total_score, total_questions, categories = {}, extra = {}) => ({
  id: ++id, survey, survey_name: NAMES[survey], survey_name_en: NAMES[survey], is_completed: true,
  completed_at: '2026-06-11T10:00:00Z', started_at: '2026-06-10T10:00:00Z', cycle_name: 'C', answered_count: total_questions,
  total_score, total_questions, overall_grade: gradeOf(total_score),
  category_scores: Object.entries(categories).map(([name, percentage], i) => ({ id: i, key: name, name, percentage, score: percentage, max_score: 100 })),
  ...extra,
});

test('the total covers only the assessments completed in both cycles', () => {
  const a = [attempt(18, 85, 71)];
  const b = [attempt(18, 40, 71), attempt(19, 46, 49), attempt(20, 55, 83)];
  const { total, common, onlyA, onlyB } = compareCycles(a, b);
  assert.deepEqual(total, { a: { score: 85, grade: 'A+' }, b: { score: 40, grade: 'C+' }, diff: -45 });
  assert.equal(assessmentNames(common, 'en'), 'Governance');
  assert.equal(assessmentNames(onlyA, 'en'), '');
  assert.equal(assessmentNames(onlyB, 'tr'), 'Çevre, Sosyal');
});

test('phases weigh by their number of questions and the grade belongs to the total', () => {
  const a = [attempt(18, 80, 100), attempt(19, 20, 50)];
  const b = [attempt(19, 50, 50), attempt(18, 50, 100)];
  const { total } = compareCycles(a, b);
  assert.deepEqual(total, { a: { score: 60, grade: 'B+' }, b: { score: 50, grade: 'B' }, diff: -10 });
});

test('cycles without a common assessment have no total', () => {
  const { total, onlyA, onlyB } = compareCycles([attempt(18, 85, 71), attempt(22, 60, 12)], [attempt(23, 60, 12)]);
  assert.equal(total, null);
  assert.equal(assessmentNames(onlyA, 'en'), 'Governance, GRI Sector: Technology & IT');
  assert.equal(assessmentNames(onlyB, 'en'), 'GRI Sector: Energy');
});

test('categories are whole percentages and the difference is that of the numbers shown', () => {
  const a = [attempt(18, 85, 71, { Board: 55.56, Pay: 95, Lobby: 10 })];
  const b = [attempt(18, 40, 71, { Board: 42.86, Pay: 95.4, Tax: 20 }), attempt(19, 46, 49, { Energy: 35.71 })];
  b[0].category_scores.push({ id: 9, key: 'Lobby', name: 'Lobby', percentage: 0, score: 0, max_score: 0 });   // all N/A
  const rows = Object.fromEntries(compareCycles(a, b).categories.map((c) => [c.name, [c.a, c.b, c.diff]]));
  assert.deepEqual(rows, { Board: [56, 43, -13], Pay: [95, 95, 0], Lobby: [10, null, null], Tax: [null, 20, null], Energy: [null, 36, null] });
  assert.equal(compareCycles(a, b).categories.at(-1).name, 'Energy');
});

test('categories of the same name in two assessments stay apart', () => {
  const both = [attempt(18, 50, 10, { Tax: 90 }), attempt(20, 50, 10, { Tax: 20 })];
  assert.deepEqual(compareCycles(both, both).categories.map((c) => [c.a, c.b]), [[90, 90], [20, 20]]);
});

test('of two completions of the same survey the later one counts', () => {
  const old = attempt(18, 10, 71, { Board: 10 });
  const now = attempt(18, 70, 71, { Board: 70 }, { completed_at: '2026-06-12T10:00:00Z' });
  const { total, categories } = compareCycles([now, old], [now]);
  assert.equal(total.a.score, 70);
  assert.equal(categories[0].a, 70);
});

test('gradeOf uses the same limits as the backend', () => {
  const source = readFileSync(new URL('../../sustindex-/questionnaire/models.py', import.meta.url), 'utf8');
  const limits = [...source.matchAll(/if score >= (\d+): return '([A-D]\+?)'/g)].map((m) => [Number(m[1]), m[2]]);
  assert.equal(limits.length, 6);
  for (const [score, grade] of limits) {
    assert.equal(gradeOf(score), grade);
    assert.notEqual(gradeOf(score - 1), grade);
  }
  assert.equal(gradeOf(0), 'D');
});
