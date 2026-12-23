// The privacy notice depends on both of these: visitors' IP addresses must not go to Google for
// fonts, and the site must not claim a legal or ISO compliance it has no evidence for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_DESCRIPTIONS, pageTitle, SITE_DESCRIPTION, SITE_TITLE } from '../lib/page-titles.ts';
import { plainPath } from '../lib/site-paths.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const sources = ['app', 'components', 'lib'].flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true })
    .map((file) => join(dir, String(file)))
    .filter((file) => /\.(tsx?|css)$/.test(file)));

test('no page loads fonts from Google', () => {
  assert.ok(sources.length > 50);
  for (const file of sources) {
    assert.doesNotMatch(read(file), /fonts\.(googleapis|gstatic)\.com|next\/font\/google/, file);
  }
});

test('every font file the stylesheet names is in the repository', () => {
  assert.match(read('app/globals.css'), /@import '\.\/fonts\/fonts\.css'/);
  const css = read('app/fonts/fonts.css');
  const files = new Set([...css.matchAll(/url\('\.\/(.+?)'\)/g)].map((m) => m[1]));
  for (const file of files) assert.ok(existsSync(join(root, 'app/fonts', file)), file);
  const shipped = readdirSync(join(root, 'app/fonts')).filter((f) => f.endsWith('.woff2'));
  assert.deepEqual([...files].sort(), shipped.sort());
  for (const family of ['IBM Plex Sans', 'IBM Plex Mono', 'Roboto']) {
    // Turkish needs latin-ext (ğ, ş, İ) as well as latin.
    const name = family.toLowerCase().replaceAll(' ', '-');
    for (const set of ['latin', 'latin-ext']) {
      assert.ok(shipped.some((f) => f.startsWith(name) && f.endsWith(`-${set}.woff2`)), `${name} ${set}`);
    }
  }
});

test('the login page makes no ISO, GDPR or KVKK compliance claim', () => {
  const claim = /(ISO|GDPR|KVKK)[^'"\n]{0,12}(Aligned|Compliant|Uyumlu)/i;
  assert.doesNotMatch(read('lib/i18n.tsx'), claim);
  assert.doesNotMatch(read('app/login/page.tsx'), claim);
});

test('no page promises a score in a number of minutes: the first phase alone has 74 questions', () => {
  for (const file of sources) assert.doesNotMatch(read(file), /twenty minutes|yirmi dakika|\b\d+ (minutes to|dakikada)/i, file);
});

test('ISO 26000 is not named as a basis of the site: no question refers to it', () => {
  for (const file of sources) assert.doesNotMatch(read(file), /ISO[ -]?26000/, file);
});

test('only GRI and TCFD are named as the basis of the site: SASB and the SDGs are hardly in the questions', () => {
  // The names of courses and the answers of the question bank may still mention them.
  const basis = read('lib/i18n.tsx').split('\n').filter((line) => !/^\s*course_/.test(line)).join('\n');
  for (const text of [basis, ...sources.filter((file) => !file.endsWith('i18n.tsx')).map(read)]) {
    assert.doesNotMatch(text, /SASB|\bSDGs?\b|BM SKA/);
  }
  for (const file of ['app/about/page.tsx', 'components/SiteFooter.tsx']) assert.match(read(file), /\['GRI', 'TCFD'\]/, file);
});

test('the description for search engines promises nothing the site does not do', () => {
  // There is no comparison with other companies.
  const descriptions = Object.values(PAGE_DESCRIPTIONS).flatMap(({ en, tr }) => [en, tr]);
  for (const text of [SITE_TITLE.en, SITE_TITLE.tr, ...descriptions]) {
    assert.doesNotMatch(text, /benchmark|kıyasla|\bpeer|\bISO\b|SASB|aligned|uyumlu|certif|sertifika/i);
  }
  // Each page has its own, and a search result shows it whole.
  assert.equal(new Set(descriptions).size, 8);
  for (const text of descriptions) assert.ok(text.length > 80 && text.length <= 165, `${text.length}: ${text}`);
  assert.equal(SITE_DESCRIPTION, PAGE_DESCRIPTIONS['/'].en);
  assert.match(read('app/layout.tsx'), /description: SITE_DESCRIPTION/);
});

test('every page has its own name in the browser tab, in both languages', () => {
  const pages = readdirSync(join(root, 'app'), { recursive: true }).map(String)
    .filter((file) => file.endsWith('page.tsx') && file !== 'page.tsx')
    .map((file) => plainPath('/' + file.replaceAll('\\', '/').replace('/page.tsx', '').replace('[id]', '7')))
    .filter((path) => path !== '/');   // app/tr/page.tsx is the first page in Turkish
  assert.ok(pages.length > 15);
  for (const lang of ['en', 'tr']) {
    for (const path of pages) assert.notEqual(pageTitle(path, lang), SITE_TITLE[lang], path);
    assert.equal(pageTitle('/', lang), SITE_TITLE[lang]);
  }
  assert.equal(pageTitle('/results/combined', 'tr'), 'Birleşik GRI raporu · Sustindex');
  assert.equal(pageTitle('/results/12', 'en'), 'Assessment report · Sustindex');
  assert.equal(pageTitle('/resultsX', 'en'), SITE_TITLE.en);
});

test('the browser tab has an icon', () => {
  for (const file of ['favicon.ico', 'icon.png', 'apple-icon.png']) assert.ok(existsSync(join(root, 'app', file)), file);
});

// With Next.js 16 a title in the metadata was put back over the name of the page after every full load.
test('only components/PageTitle.tsx sets a title', () => {
  const files = readdirSync(new URL('../app/', import.meta.url), { recursive: true }).filter((f) => /(layout|page)\.tsx$/.test(f));
  assert.ok(files.length > 20);
  for (const f of files) assert.doesNotMatch(read('app/' + f), /export const metadata[^;]*\btitle:|<title>|document\.title/, f);
  assert.match(read('components/PageTitle.tsx'), /<title>\{pageTitle\(path, lang\)\}<\/title>/);
});

test('a completed course is not called a certificate: the site issues none', () => {
  for (const file of sources) assert.doesNotMatch(read(file), /certificate|sertifika/i, file);
});
