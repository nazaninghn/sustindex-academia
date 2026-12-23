// What the course pages show about a course.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { courseDuration, levelKey } from '../lib/course-info.ts';

test('a duration gets a unit when it is a number, and is not shown when it is empty', () => {
  assert.deepEqual(courseDuration('4', 'tr'), { value: '4', unit: 'sa' });
  assert.deepEqual(courseDuration(' 2.5 ', 'en'), { value: '2.5', unit: 'h' });
  assert.deepEqual(courseDuration('4-6', 'tr'), { value: '4-6', unit: 'sa' });
  assert.deepEqual(courseDuration('4 saat', 'tr'), { value: '4 saat', unit: '' });
  assert.deepEqual(courseDuration('3h 20m', 'en'), { value: '3h 20m', unit: '' });
  for (const empty of ['', '  ', null, undefined]) assert.equal(courseDuration(empty, 'tr'), null);
});

test('every level has a name in both languages', () => {
  const texts = readFileSync(new URL('../lib/i18n.tsx', import.meta.url), 'utf8');
  for (const level of ['beg', 'int', 'adv']) {
    assert.equal(levelKey(level), `courses_level_${level}`);
    assert.match(texts, new RegExp(`${levelKey(level)}:\\s+\\{ en: '\\w+',\\s*tr: '\\S+' \\}`));
  }
});
