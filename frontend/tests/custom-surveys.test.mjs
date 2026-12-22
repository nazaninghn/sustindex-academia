import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, customSurveyStates, localised, phaseOfAttempt } from '../lib/dashboard-data.ts';
import { getGriRef } from '../lib/gri-references.ts';

const SOCIAL = 'Bolum 3: Sosyal Performans';
const attempt = (id, survey, name, extra = {}) => ({
  id, survey, survey_name: name, is_custom: survey > 29, is_completed: false, completed_at: null, total_score: 0,
  overall_grade: null, answered_count: 2, total_questions: 10, started_at: '2026-01-01T00:00:00Z', cycle_name: '2026', ...extra,
});
const done = (id, survey, name, score, extra = {}) =>
  attempt(id, survey, name, { is_completed: true, completed_at: `2026-02-${String(id).padStart(2, '0')}T00:00:00Z`, total_score: score, overall_grade: 'B', answered_count: 10, ...extra });
const own = (id, name, extra = {}) => ({ id, name, is_custom: true, question_count: 10, allow_multiple_attempts: true, ...extra });
const TISAX = own(1000001, 'TISAX');
const state = (attempts, survey = TISAX) => customSurveyStates([survey], attempts)[0];

test('a questionnaire made in the admin is in no phase, whatever its name', () => {
  assert.equal(phaseOfAttempt(done(1, 20, SOCIAL, 80)), 3);
  assert.equal(phaseOfAttempt(done(2, 1000001, `${SOCIAL} (Copy)`, 80)), 0);
  assert.equal(phaseOfAttempt({ survey_name: SOCIAL }), 3);   // a backend that does not send is_custom yet
});

test('a copy of a phase changes nothing in the GRI figures', () => {
  const surveys = [{ id: 20, name: SOCIAL, question_count: 116 }];
  const real = [done(1, 20, SOCIAL, 80)];
  const copy = own(1000001, `${SOCIAL} (Copy)`, { question_count: 3 });
  const before = buildModel(real, surveys, '2026');
  const after = buildModel([...real, done(2, copy.id, copy.name, 0)], [copy, ...surveys], '2026');
  assert.deepEqual(after.overall, before.overall);
  assert.deepEqual(after.phases, before.phases);
  assert.deepEqual(after.results, before.results);
  // the question count of an unstarted phase comes from the phase, even when the copy is listed first
  assert.equal(buildModel([], [copy, ...surveys]).phases[2].total, 116);
});

test('only questionnaires that can be answered are listed, in the order of the API', () => {
  const surveys = [{ id: 20, name: SOCIAL, question_count: 116, is_custom: false }, own(1000002, 'ISO 14001'), TISAX,
    own(1000003, 'Being prepared', { question_count: 0 }), { id: 5, name: 'No flag', question_count: 4 }];
  assert.deepEqual(customSurveyStates(surveys, []).map((s) => s.survey.name), ['ISO 14001', 'TISAX']);
});

test('status follows the attempts of that questionnaire', () => {
  assert.deepEqual([state([]).status, state([]).total, state([]).canRestart], ['available', 10, false]);

  const live = state([attempt(1, TISAX.id, 'TISAX'), done(9, 1000002, 'ISO 14001', 90)]);
  assert.deepEqual([live.status, live.live.id, live.result, live.answered, live.pct], ['in_progress', 1, null, 2, 20]);

  const finished = state([done(1, TISAX.id, 'TISAX', 55)]);
  assert.deepEqual([finished.status, finished.live, finished.result.total_score, finished.pct, finished.canRestart], ['completed', null, 55, 100, true]);
});

test('the last result stays visible while a new attempt is in progress', () => {
  const s = state([done(1, TISAX.id, 'TISAX', 55), attempt(2, TISAX.id, 'TISAX')]);
  assert.deepEqual([s.status, s.live.id, s.result.id, s.answered, s.canRestart], ['in_progress', 2, 1, 2, false]);
});

test('replaced and abandoned attempts are not shown as the current one', () => {
  const replaced = done(1, TISAX.id, 'TISAX', 0, { is_completed: false });
  const s = state([replaced, attempt(2, TISAX.id, 'TISAX'), done(3, TISAX.id, 'TISAX', 70)]);
  assert.deepEqual([s.status, s.live, s.result.id], ['completed', null, 3]);
  assert.equal(state([replaced]).status, 'available');
});

test('no new attempt when the admin allows a single one', () => {
  assert.equal(state([done(1, TISAX.id, 'TISAX', 55)], own(TISAX.id, 'TISAX', { allow_multiple_attempts: false })).canRestart, false);
});

test('texts follow the UI language and fall back to the main field', () => {
  const s = own(1, 'TISAX', { name_tr: 'TISAX Anketi', name_en: '', description: 'Info' });
  assert.deepEqual([localised(s, 'name', 'tr'), localised(s, 'name', 'en'), localised(s, 'description', 'tr'), localised(TISAX, 'description', 'en')],
    ['TISAX Anketi', 'TISAX', 'Info', '']);
});

test('GRI links are shown only for categories that name GRI', () => {
  assert.equal(getGriRef('GRI Sector: Technology & IT').standard, 'GRI Sector');
  assert.equal(getGriRef('GRI 2 · General Disclosures').standard, 'GRI 2');
  assert.deepEqual(['Sector requirements', 'Foundation', 'Infrastructure', '', undefined].map((c) => getGriRef(c)), [null, null, null, null, null]);
});
