// The combined report speaks from a company's own answers: it may not certify, rank or sign anything for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aboutReport, maturityLabel, maturityNarrative, scoreBasis } from '../lib/report-texts.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const SCORES = [0, 34, 35, 49, 50, 64, 65, 79, 80, 100];
// compliance, rank among other companies, "confirmed"
const CLAIMS = /uyum sağla|tam uyum|(?<!\p{L})lider(?!\p{L})|lider konum|üst kademe|liderliğiniz doğrulandı|kamuoyuyla paylaş|full gri alignment|compliant|\bleader\b|\bleading\b|leads the|upper tier|is confirmed|publicly disclosed/iu;

test('no level claims compliance or a place among other companies', () => {
  for (const lang of ['en', 'tr']) {
    for (const score of SCORES) {
      const text = `${maturityLabel(score, lang)} ${maturityNarrative(score, lang)}`;
      assert.doesNotMatch(text, CLAIMS, `${lang} ${score}`);
      assert.match(text, lang === 'tr' ? /Yanıtlarınıza göre/ : /According to your answers/);
    }
  }
  assert.equal(new Set(SCORES.map((s) => maturityLabel(s, 'tr'))).size, 5);
  assert.equal(maturityLabel(79.9, 'en'), 'Advanced');
  assert.equal(maturityLabel(80, 'en'), 'Mature');
});

test('the texts of the server keep to the same rule', () => {
  const server = read('../../sustindex-/questionnaire/gri_recommendations.py');
  const texts = [...server.matchAll(/'(?:description|description_tr|title|title_tr|excellent|good|developing|initial|critical)':\s*f?(['"])(.+?)\1,\n/g)].map((m) => m[2]);
  assert.ok(texts.length > 60, `${texts.length} texts found`);
  for (const text of texts) assert.doesNotMatch(text, CLAIMS, text);
});

test('the score says what it rests on', () => {
  assert.match(scoreBasis(1, 5, 'tr'), /5 aşamadan tamamlanan 1 aşamadaki kendi yanıtlarınıza dayanır; kalan aşamalar/);
  assert.match(scoreBasis(1, 5, 'en'), /your own answers in 1 of 5 phases and may change/);
  assert.doesNotMatch(scoreBasis(5, 5, 'tr'), /kalan/);
  assert.doesNotMatch(scoreBasis(5, 5, 'en'), /may change/);
});

test('the report writes no GRI statement of use in the name of the company', () => {
  assert.match(aboutReport('Atlas A.Ş.', 2, 5, 'tr'), /^Bu rapor, Atlas A\.Ş\. tarafından .* 2\/5 aşama .* öz değerlendirmedir/);
  assert.match(aboutReport('Atlas', 2, 5, 'en'), /answers of Atlas to questions .* 2\/5 phases .* self-assessment/);
  assert.match(aboutReport('', 2, 5, 'tr'), /^Bu rapor, GRI Standartları/);
  assert.match(aboutReport('', 2, 5, 'en'), /from the answers to questions/);
  assert.doesNotMatch(read('../app/results/combined/page.tsx'), /Statement of Use|Kullanım Beyanı|with reference to the GRI/i);
});
