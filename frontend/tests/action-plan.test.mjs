// The action plan: a recommendation is added once, and a failed request is told to the user.
// "Track" on the results page forgot after a reload what it had added, and a double click added it twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inActionPlan } from '../lib/dashboard-data.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(join(root, file), 'utf8');
const results = read('app/results/[id]/page.tsx');

test('a task is recognised in both languages, and only for its own assessment', () => {
  const rec = { title: 'Set targets', title_tr: 'Hedef belirleyin', title_en: 'Set targets', attemptId: 7 };
  assert.ok(inActionPlan(rec, [{ title: 'Hedef belirleyin', attempt: 7 }]));
  assert.ok(inActionPlan(rec, [{ title: 'Set targets', attempt: 7 }]));
  assert.ok(!inActionPlan(rec, [{ title: 'Set targets', attempt: 8 }, { title: 'Set targets', attempt: null }]));
  assert.ok(!inActionPlan(rec, []));
});

test('the results page knows the tasks before it adds one, and one at a time', () => {
  assert.match(results, /const known = tasks \?\? await actionTaskAPI\.getMyTasks\(/);
  assert.match(results, /setTasks\(there \? known : \[\.\.\.known, await actionTaskAPI\.createTask\(task\)\]\)/);
  assert.match(results, /disabled=\{adding !== null\}/);
});

test('the dashboard offers a recommendation only while the plan is known', () => {
  assert.match(read('components/dashboard/sections.tsx'), /disabled=\{added \|\| busy === k \|\| tasksState !== 'done'\}/);
});

test('a list that did not load is not shown as an empty one', () => {
  for (const file of ['app/action-plan/page.tsx', 'app/compare/page.tsx']) {
    assert.match(read(file), /catch \{ if \(active\) setFailed\(true\); \}/, file);
    assert.match(read(file), /<LoadError/, file);
  }
  assert.doesNotMatch(read('app/action-plan/page.tsx') + results, /catch \{ \/\* ignore \*\/ \}/);
});

test('no button sits inside a link: the Tab key would stop on it twice', () => {
  for (const dir of ['app', 'components']) {
    for (const name of readdirSync(join(root, dir), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'))) {
      assert.doesNotMatch(read(join(dir, name)), /<(Link|a)\b[^<]*>\s*<button/, name);
    }
  }
});
