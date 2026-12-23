import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { combinedReportHref, indexStatus, mergeRecommendations, shortList } from '../lib/combined-report.ts';
import { CORE_INDEX, SECTOR_STANDARDS } from '../lib/gri-content-index.ts';
import { PHASES, phaseOf } from '../lib/dashboard-data.ts';

const fixture = JSON.parse(readFileSync(new URL('../../sustindex-/data/fixtures/questionnaire_v5.json', import.meta.url), 'utf8'));
const surveys = new Map(fixture.filter((r) => r.model === 'questionnaire.survey').map((r) => [r.pk, r.fields]));
const categories = fixture.filter((r) => r.model === 'questionnaire.category').map((r) => r.fields);

test('the content index lists every category of the questionnaire, with the same names', () => {
  for (const { num } of PHASES) {
    const inPhase = categories.filter((c) => phaseOf(surveys.get(c.survey).name) === num);
    if (num === 5) {
      assert.deepEqual(inPhase.map((c) => c.name).sort(), Object.keys(SECTOR_STANDARDS).sort());
    } else {
      assert.deepEqual(
        CORE_INDEX[num].map(({ code, en, tr }) => [code, en, tr]),
        inPhase.sort((a, b) => a.order - b.order).map((c) => [c.name, c.name_en, c.name_tr]),
      );
      assert.ok(CORE_INDEX[num].every((r) => r.gri.startsWith('GRI ')));
    }
  }
});

test('indexStatus tells assessed, unscored and pending criteria apart', () => {
  const cats = [{ key: 'G1', percentage: 71.4, max_score: 20 }, { key: 'G2', percentage: 0, max_score: 20 }, { key: 'G3', percentage: 0, max_score: 0 }];
  assert.deepEqual(indexStatus(cats, 'G1'), { state: 'covered', pct: 71 });
  assert.deepEqual(indexStatus(cats, 'G2'), { state: 'covered', pct: 0 });
  assert.deepEqual(indexStatus(cats, 'G3'), { state: 'unscored', pct: null });
  assert.deepEqual(indexStatus(undefined, 'G1'), { state: 'pending', pct: null });
});

test('mergeRecommendations lists an action once, with all its categories', () => {
  const rec = (title, category, phase, priority, score_pct) => ({ title, category, phase, priority, score_pct });
  const merged = mergeRecommendations([
    rec('A', 'G1', 'Governance', 'Medium', 55),
    rec('B', 'E1', 'Environment', 'Low', 70),
    rec('A', 'EC1', 'Economic', 'High', 30),
    rec('A', 'G1', 'Governance', 'Medium', 55),
  ]);
  assert.deepEqual(merged.map((r) => r.title), ['A', 'B']);
  assert.deepEqual(merged[0].categories, ['G1', 'EC1']);
  assert.deepEqual(merged[0].phases, ['Governance', 'Economic']);
  assert.equal(merged[0].priority, 'High');
  assert.equal(merged[0].score_pct, 30);
});

test('the report page has no double-encoded text', () => {
  const page = readFileSync(new URL('../app/results/combined/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /[ÃÂÄÅ][\u0080-\u00bf]|â€|\uFEFF/);
});

test('mergeRecommendations keeps the score of each category, lowest first', () => {
  const [card] = mergeRecommendations([
    { title: 'A', category: 'G4', priority: 'Low', score_pct: 70 },
    { title: 'A', category: 'G1', priority: 'Medium', score_pct: 43 },
    { title: 'A', category: 'G2', priority: 'Medium', score_pct: 55 },
  ]);
  assert.deepEqual(card.applies_to, [
    { category: 'G1', score_pct: 43 }, { category: 'G2', score_pct: 55 }, { category: 'G4', score_pct: 70 },
  ]);
  assert.deepEqual([card.priority, card.score_pct, card.phases], ['Medium', 43, []]);
});

test('shortList names the first three and counts the rest', () => {
  assert.equal(shortList(['A', 'B']), 'A · B');
  assert.equal(shortList(['A', 'B', 'C', 'D', 'E']), 'A · B · C +2');
});

test('the address of a report names its cycle, also when the name has special characters or is empty', () => {
  for (const cycle of ['2026', 'Q1 & Q2 / 2026?', 'Çevre dönemi #1', '']) {
    const { pathname, searchParams } = new URL(combinedReportHref(cycle), 'https://example.com');
    assert.deepEqual([pathname, searchParams.get('cycle')], ['/results/combined', cycle]);
  }
});

test('the report page names its cycle, on the screen and in the PDF', () => {
  const page = readFileSync(new URL('../app/results/combined/page.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(page, /getCombinedReport\(wantedCycle\)/);
  assert.match(page, /<span className=\{cycles\.length > 1 \? 'print-only' : undefined\}>\{cycleName\(cycle\)\}<\/span>/);
  assert.match(css, /\.rp-cycle \.print-only \{ display: none; \}/);
});
