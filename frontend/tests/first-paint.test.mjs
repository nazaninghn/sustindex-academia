// The public pages are readable from the first paint: a text must not wait for the scripts or a photo.
// On a slow phone the headline of the first page came after 3 to 5 seconds, on an empty frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const css = read('app/globals.css') + read('app/about/about.css');
const landing = read('app/LandingPage.tsx');
const about = read('app/about/page.tsx');

test('the text of the first screen plays by CSS alone', () => {
  assert.match(landing, /className="sx2-copy sx2-go"/);
  assert.match(about, /className="ab-sec ab-intro ab-in"/);
});

test('a section is hidden only by the class that the scripts give it', () => {
  // ":not(.playing)" hides what the server sends, until the scripts run.
  assert.doesNotMatch(css, /:not\(\.(sx2-go|sx3-in|ab-in)\)/);
  assert.match(read('lib/use-reveal.ts'), /useState<Reveal>\('shown'\)/);
});
