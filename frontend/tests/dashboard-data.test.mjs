// Calculations behind the dashboard analytics. Inputs below are test fixtures only;
// the app itself never fabricates data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, cyclesOf, hasTrend, inActionPlan, bandOf, phaseOf, rankCategories, categoriesOf, categoryAvailable, bandCounts, strongest, weakest } from '../lib/dashboard-data.ts';

let id = 0;
const surveyIds = new Map();                      // same survey name => same survey id (like the real data)
const sid = (name) => { if (!surveyIds.has(name)) surveyIds.set(name, 100 + surveyIds.size); return surveyIds.get(name); };
const att = (name, o = {}) => ({
  id: ++id, survey: sid(name), survey_name: name, is_completed: false, completed_at: null, total_score: 0, overall_grade: null,
  answered_count: 0, total_questions: 10, started_at: '2026-01-01T00:00:00Z', cycle_name: 'Q1', category_scores: [], ...o,
});
const done = (name, score, day, o = {}) =>
  att(name, { is_completed: true, completed_at: `2026-0${day[0]}-${day[1]}T10:00:00Z`, total_score: score, overall_grade: 'A', answered_count: 10, ...o });

const GOV = 'Bölüm 1: Yönetişim ve Strateji', ENV = 'Bolum 2: Cevre Performansi', SOC = 'Bolum 3: Sosyal Performans', ECO = 'Bolum 4: Ekonomik Performans';

test('phase names map to the five GRI phases', () => {
  assert.deepEqual([GOV, ENV, SOC, ECO, 'GRI Sector: Retail & Trade', 'Other'].map(phaseOf), [1, 2, 3, 4, 5, 0]);
});

test('bands use the thresholds the dashboard already used (60 / 35)', () => {
  assert.deepEqual([100, 60, 59.9, 35, 34.9, 0].map(bandOf), ['strong', 'strong', 'developing', 'developing', 'gap', 'gap']);
});

test('overall score averages each phase\'s latest completed score', () => {
  const m = buildModel([done(GOV, 80, ['1', '10']), done(ENV, 60, ['1', '11']), att(SOC)]);
  assert.equal(m.overall.score, 70);
  assert.equal(m.overall.phases, 2);
  assert.equal(m.completedCount, 2);
  assert.equal(m.inProgressCount, 1);
});

test('overall score is weighted by the number of questions, like the combined report', () => {
  // Same scores and question counts as CombinedReportTest.SURVEYS in questionnaire/tests/test_combined_report.py => 72
  const q = (n) => ({ total_questions: n });
  const m = buildModel([
    done(GOV, 100, ['1', '10'], q(3)), done(ENV, 50, ['1', '11'], q(2)), done(SOC, 75, ['1', '12'], q(2)),
    done(ECO, 0, ['1', '13'], q(1)), done('GRI Sector: Technology & IT', 100, ['1', '14'], q(1)),
  ]);
  assert.equal(Math.round(m.overall.score), 72);
  assert.equal(m.overall.phases, 5);
});

test('a recommendation is recognised in the action plan in either language', () => {
  const rec = { title: 'Enerji Planı', title_tr: 'Enerji Planı', title_en: 'Energy Plan', attemptId: 7 };
  assert.ok(inActionPlan(rec, [{ title: 'Energy Plan', attempt: 7 }]));
  assert.ok(inActionPlan(rec, [{ title: 'Enerji Planı', attempt: 7 }]));
  assert.ok(!inActionPlan(rec, [{ title: 'Energy Plan', attempt: 8 }, { title: 'Other', attempt: 7 }]));
});

test('phases unlock sequentially inside the active cycle (Surveys-page rule)', () => {
  const m = buildModel([done(GOV, 80, ['1', '10']), att(ENV, { answered_count: 4, total_questions: 10 })]);
  assert.deepEqual(m.phases.map((p) => p.status), ['completed', 'in_progress', 'locked', 'locked', 'locked']);
  const m2 = buildModel([done(GOV, 80, ['1', '10'])]);
  assert.deepEqual(m2.phases.map((p) => p.status), ['completed', 'available', 'locked', 'locked', 'locked']);
  assert.equal(m2.completionPct, 20);
});

test('completing a phase in another cycle does not unlock the next phase in the active cycle', () => {
  const old = done(GOV, 90, ['1', '10'], { cycle_name: 'Old' });
  const fresh = att(GOV, { cycle_name: 'New' });          // newest attempt => active cycle "New"
  const m = buildModel([old, fresh]);
  assert.equal(m.activeCycle, 'New');
  assert.deepEqual(m.phases.map((p) => p.status), ['in_progress', 'locked', 'locked', 'locked', 'locked']);
  assert.equal(m.latest[1].score, 90);                    // but the earlier real result is still the phase's latest score
});

test('a superseded attempt is neither "in progress" nor a scored result (the API reports its score as 0)', () => {
  const first = att(GOV, { is_completed: false, completed_at: '2026-01-10T10:00:00Z', total_score: 0 });   // superseded
  const second = done(GOV, 70, ['2', '10']);
  const m = buildModel([first, second]);
  assert.equal(m.inProgressCount, 0);
  assert.equal(m.completedCount, 1);
  assert.equal(m.results.length, 1);
  assert.equal(m.latest[1].score, 70);
  assert.equal(m.previous[1], null);
  assert.equal(hasTrend(m), false);
});

test('previous result and trend exist only for two completed results of the SAME survey', () => {
  const a = done(GOV, 50, ['1', '10'], { survey: 18 });
  const b = done(GOV, 70, ['2', '10'], { survey: 18 });
  const m = buildModel([a, b]);
  assert.equal(m.latest[1].score, 70);
  assert.equal(m.previous[1].score, 50);
  assert.equal(hasTrend(m), true);
});

test('different sector surveys share phase 5 but are never compared with each other', () => {
  const retail = done('GRI Sector: Retail & Trade', 40, ['1', '10'], { survey: 29 });
  const energy = done('GRI Sector: Energy & Utilities', 90, ['2', '10'], { survey: 26 });
  const m = buildModel([retail, energy]);
  assert.equal(m.latest[5].score, 90);
  assert.equal(m.previous[5], null);
  assert.equal(hasTrend(m), false);
});

test('no trend and no previous result when every phase has a single completion', () => {
  const m = buildModel([done(GOV, 80, ['1', '10']), done(ENV, 60, ['1', '11'])]);
  assert.equal(hasTrend(m), false);
  assert.equal(m.previous[1], null);
});

test('questions: answered / applicable use attempt totals, then survey counts; Sector stays unknown', () => {
  const surveys = [
    { id: 1, name: GOV, question_count: 20 }, { id: 2, name: ENV, question_count: 30 }, { id: 3, name: SOC, question_count: 40 },
    { id: 4, name: ECO, question_count: 50 }, { id: 5, name: 'GRI Sector: A', question_count: 12 }, { id: 6, name: 'GRI Sector: B', question_count: 13 },
  ];
  const m = buildModel([done(GOV, 80, ['1', '10'], { answered_count: 18, total_questions: 20 }), att(ENV, { answered_count: 5, total_questions: 30 })], surveys);
  assert.equal(m.answered, 23);
  assert.equal(m.applicable, 20 + 30 + 40 + 50);          // Sector excluded: several sector surveys, none chosen
  assert.equal(m.applicableComplete, false);
  assert.deepEqual(m.phases.map((p) => p.remaining), [0, 25, 40, 50, null]);
});

test('empty account: no results, no overall score', () => {
  const m = buildModel([]);
  assert.equal(m.hasResults, false);
  assert.equal(m.overall, null);
  assert.equal(m.phases[0].status, 'available');
});

test('category ranking uses each phase\'s latest result only', () => {
  const cats = (a, b) => [{ id: 1, name: 'E1', percentage: a }, { id: 2, name: 'E2', percentage: b }];
  const old = att(GOV, { completed_at: '2026-01-05T10:00:00Z', total_score: 10, category_scores: cats(5, 5) });   // superseded
  const cur = done(GOV, 70, ['2', '10'], { category_scores: cats(90, 20) });
  const m = buildModel([old, cur]);
  const r = rankCategories(m, { [cur.id]: { 1: 'Alpha' } });
  assert.deepEqual(r.map((c) => [c.name, c.pct, c.band]), [['Alpha', 90, 'strong'], ['E2', 20, 'gap']]);
  assert.deepEqual(bandCounts(r), { strong: 1, developing: 0, gap: 1 });
  assert.equal(strongest(r, 1)[0].pct, 90);
  assert.equal(weakest(r, 1)[0].pct, 20);
});

test('categories without applicable points are unavailable, never shown as 0%', () => {
  assert.equal(categoryAvailable({ id: 1, name: 'x', percentage: 0, score: 0, max_score: 0 }), false);
  assert.equal(categoryAvailable({ id: 1, name: 'x', percentage: 0, score: 0, max_score: 4 }), true);   // a real 0%
  assert.equal(categoryAvailable({ id: 1, name: 'x', percentage: NaN, max_score: 4 }), false);
  const a = done(GOV, 70, ['2', '10'], { category_scores: [
    { id: 1, name: 'Real zero', percentage: 0, score: 0, max_score: 4 },
    { id: 2, name: 'No points', percentage: 0, score: 0, max_score: 0 },
    { id: 3, name: 'Good', percentage: 80, score: 8, max_score: 10 },
  ] });
  const m = buildModel([a]);
  assert.deepEqual(rankCategories(m).map((c) => c.name), ['Real zero', 'Good']);
  assert.deepEqual(categoriesOf(m.latest[1]).map((c) => c.pct), [0, 80]);
});

test('cycle selector: cycles are listed most recent first and the default is the latest cycle', () => {
  const a = [done(GOV, 90, ['1', '10'], { cycle_name: 'Old' }), att(GOV, { cycle_name: 'New' }), att(ENV, { cycle_name: '' })];
  assert.deepEqual(cyclesOf(a), ['', 'New', 'Old']);
  const m = buildModel(a);
  assert.deepEqual(m.cycles, ['', 'New', 'Old']);
  assert.equal(m.latestCycle, '');
  assert.equal(m.activeCycle, '');
});

test('cycle selector: choosing a cycle re-evaluates progress in that cycle with the same locking rule', () => {
  const old = done(GOV, 90, ['1', '10'], { cycle_name: 'Old' });
  const fresh = att(GOV, { cycle_name: 'New', answered_count: 3 });
  const def = buildModel([old, fresh]);
  const sel = buildModel([old, fresh], [], 'Old');
  assert.equal(sel.activeCycle, 'Old');
  assert.deepEqual(sel.phases.map((p) => p.status), ['completed', 'available', 'locked', 'locked', 'locked']);
  assert.equal(sel.phasesCompleted, 1);
  assert.equal(sel.answered, 10);
  assert.deepEqual(def.phases.map((p) => p.status), ['in_progress', 'locked', 'locked', 'locked', 'locked']);
  // scores are not cycle-scoped: one scored result per survey, identical whichever cycle is selected
  assert.deepEqual(sel.overall, def.overall);
  assert.equal(sel.latest[1].id, def.latest[1].id);
  assert.equal(sel.inProgressCount, def.inProgressCount);
});

test('cycle selector: an unknown cycle falls back to the latest cycle', () => {
  const a = [done(GOV, 90, ['1', '10'], { cycle_name: 'Old' }), att(GOV, { cycle_name: 'New' })];
  assert.deepEqual(buildModel(a, [], 'Nope'), buildModel(a));
  assert.deepEqual(buildModel(a, [], null), buildModel(a));
});

test('a phase completed earlier in a cycle but re-completed later is flagged superseded, never scored and never "completed"', () => {
  const first = att(GOV, { cycle_name: 'Q1', is_completed: false, completed_at: '2026-01-10T10:00:00Z', total_score: 0, answered_count: 10 });
  const second = done(GOV, 70, ['2', '10'], { cycle_name: 'Q2' });
  const q1 = buildModel([first, second], [], 'Q1');
  assert.equal(q1.phases[0].superseded, true);
  assert.equal(q1.phases[0].status, 'available');
  assert.equal(q1.phases[0].answered, 0);
  assert.equal(q1.phasesCompleted, 0);
  const q2 = buildModel([first, second], [], 'Q2');
  assert.equal(q2.phases[0].superseded, false);
  assert.equal(q2.phases[0].status, 'completed');
});

test('progress counts the questions the user was shown, the overall score weighs all of them', () => {
  const model = buildModel([
    done(GOV, 60, ['1', '10'], { answered_count: 7, shown_questions: 7, total_questions: 10 }),
    done(ENV, 90, ['1', '11'], { answered_count: 20, shown_questions: 20, total_questions: 30 }),
  ], []);
  assert.deepEqual(model.phases.slice(0, 2).map((p) => [p.answered, p.total, p.pct]), [[7, 7, 100], [20, 20, 100]]);
  assert.equal(model.overall.score, (60 * 10 + 90 * 30) / 40);
});
