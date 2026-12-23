// Dates follow the language of the site, whatever the browser is set to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fullDate, isPast } from '../lib/dates.ts';

test('a date is written in the language of the site', () => {
  assert.equal(fullDate('2026-12-23T12:00:00Z', 'tr'), '23 Ara 2026');
  assert.equal(fullDate('2026-12-23T12:00:00Z', 'en'), '23 Dec 2026');
  assert.equal(fullDate(new Date(2026, 1, 3), 'tr'), '03 Şub 2026');
});

test('a missing or wrong date is an empty text, not 1970 or "Invalid Date"', () => {
  for (const wrong of [null, undefined, '', 'soon']) assert.equal(fullDate(wrong, 'tr'), '', String(wrong));
});

test('a date without a time is the same day in every time zone', () => {
  const before = process.env.TZ;
  try {
    for (const zone of ['America/Los_Angeles', 'UTC', 'Europe/Istanbul', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      assert.equal(fullDate('2026-12-23', 'tr'), '23 Ara 2026', zone);
      // Due today is in time until the day is over.
      assert.equal(isPast('2026-12-23', new Date(2026, 11, 23, 0, 1)), false, zone);
      assert.equal(isPast('2026-12-23', new Date(2026, 11, 23, 23, 59)), false, zone);
      assert.equal(isPast('2026-12-23', new Date(2026, 11, 24, 0, 1)), true, zone);
    }
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
  assert.equal(isPast(null), false);
  assert.equal(isPast(undefined), false);
});

test('no page leaves the choice of the language to the browser', () => {
  const root = new URL('../', import.meta.url);
  const files = ['app', 'components', 'lib'].flatMap((dir) =>
    readdirSync(new URL(`${dir}/`, root), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`));
  assert.ok(files.length > 50);
  for (const file of files) {
    assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /toLocale(Date|Time)?String\(\s*(\)|undefined)/, file);
  }
});
