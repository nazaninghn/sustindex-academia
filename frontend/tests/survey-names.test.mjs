import test from 'node:test';
import assert from 'node:assert/strict';
import { surveyLabel } from '../lib/survey-names.ts';
import { buildModel, phaseOf } from '../lib/dashboard-data.ts';

const sector = {
  survey_name: 'GRI Sector: Technology & IT',
  survey_name_tr: 'GRI Sektörü: Teknoloji & BT',
  survey_name_en: 'GRI Sector: Technology & IT',
};

test('surveyLabel shows the name in the UI language', () => {
  assert.equal(surveyLabel(sector, 'tr'), 'GRI Sektörü: Teknoloji & BT');
  assert.equal(surveyLabel(sector, 'en'), 'GRI Sector: Technology & IT');
});

test('surveyLabel falls back to survey_name, then to an empty string', () => {
  assert.equal(surveyLabel({ survey_name: 'Bolum 2: Cevre Performansi' }, 'tr'), 'Bolum 2: Cevre Performansi');
  assert.equal(surveyLabel({ survey_name: 'X', survey_name_tr: '', survey_name_en: null }, 'tr'), 'X');
  assert.equal(surveyLabel({ survey_name: null }, 'tr'), '');
  assert.equal(surveyLabel(null, 'en'), '');
});

test('the sector phase still works when the survey names arrive in Turkish', () => {
  const row = {
    id: 9, survey: 22, ...sector, is_completed: true, completed_at: '2026-06-11T10:00:00Z', total_score: 62,
    overall_grade: 'C', answered_count: 12, total_questions: 12, started_at: '2026-06-10T10:00:00Z', cycle_name: 'C1',
  };
  assert.equal(phaseOf(row.survey_name), 5);
  const model = buildModel([row], [{ id: 22, name: sector.survey_name_tr, name_en: sector.survey_name_en, question_count: 12 }]);
  assert.equal(model.phases[4].status, 'completed');
  assert.equal(model.latest[5].score, 62);
  assert.equal(surveyLabel(model.latest[5].attempt, 'tr'), 'GRI Sektörü: Teknoloji & BT');
});
