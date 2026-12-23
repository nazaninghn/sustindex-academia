// The privacy notice depends on both of these: visitors' IP addresses must not go to Google for
// fonts, and the site must not claim a legal or ISO compliance it has no evidence for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  assert.doesNotMatch(read('lib/i18n.tsx').replace(/ISO 26000/g, ''), claim);
  assert.doesNotMatch(read('app/login/page.tsx'), claim);
});
