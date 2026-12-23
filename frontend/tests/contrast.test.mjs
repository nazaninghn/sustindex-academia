// Text has to be readable: at least 4.5:1 against every light background of the site (WCAG 2.1 AA).
// The greys of the brand palette were too light for that (2.2:1 and 4.1:1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const token = (name) => {
  const hex = css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6});`))?.[1];
  assert.ok(hex, `--${name} is defined`);
  return hex;
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

const TEXT = ['ink', 'ink-2', 'ink-3', 'ink-4', 'olive-deep', 'danger', 'amber-text', 'orange-text', 'olive-text', 'teal-text'];
const BACKGROUNDS = ['cream', 'cream-deep', 'paper', 'olive-wash', 'cream-pill'];

test('every text colour can be read on every light background', () => {
  assert.ok(Math.abs(contrast('#000000', '#FFFFFF') - 21) < 0.01);
  for (const text of TEXT) for (const background of BACKGROUNDS) {
    const ratio = contrast(token(text), token(background));
    assert.ok(ratio >= 4.5, `--${text} on --${background}: ${ratio.toFixed(2)}`);
  }
});

test('the bar colours that are too light for letters have a readable variant', () => {
  const source = readFileSync(new URL('../lib/utils.ts', import.meta.url), 'utf8');
  const variants = source.match(/const TEXT_COLOR[^{]*\{([^}]*)\}/)?.[1] ?? '';
  const bars = source.slice(source.indexOf('export function gradeColor'), source.indexOf('const TEXT_COLOR'));
  for (const [, color] of bars.matchAll(/return '([^']+)'/g)) {
    const hex = color.startsWith('var(') ? token(color.slice(6, -1)) : color;
    if (BACKGROUNDS.every((b) => contrast(hex, token(b)) >= 4.5)) continue;
    assert.ok(variants.includes(`'${color}':`), `${color} needs a variant in TEXT_COLOR`);
  }
  for (const [, name] of variants.matchAll(/: +'var\(--([a-z-]+)\)'/g)) assert.ok(TEXT.includes(name), name);
});
