/* Comparison of two assessment cycles.
 *
 * Pure functions (no React, no I/O) behind the compare page. Covered by
 * tests/compare-cycles.test.mjs.
 *
 * Only the assessments completed in BOTH cycles count towards the totals: a
 * cycle with one finished phase next to a cycle with five would otherwise
 * compare Governance with the average of everything.
 */

import { categoryAvailable, phaseOfAttempt, PHASES, type DashAttempt } from './dashboard-data.ts';
import { surveyLabel } from './survey-names.ts';
import { gradeOf } from './grades.ts';

export interface CycleTotal { score: number; grade: string }

export interface CategoryDiff {
  key: string;
  name: string;
  /** Whole percentages, as everywhere else on the site; null = not assessed or not applicable in that cycle. */
  a: number | null;
  b: number | null;
  diff: number | null;
}

export interface CycleComparison {
  /** null when the cycles have no completed assessment in common. */
  total: { a: CycleTotal; b: CycleTotal; diff: number } | null;
  /** Assessments behind `total`, and those completed in one of the cycles only. */
  common: DashAttempt[];
  onlyA: DashAttempt[];
  onlyB: DashAttempt[];
  categories: CategoryDiff[];
}

const surveyKey = (a: DashAttempt) => a.survey ?? a.survey_name ?? '';

/** The latest completion of every survey, in phase order. */
function latestPerSurvey(attempts: DashAttempt[]): DashAttempt[] {
  const latest = new Map<number | string, DashAttempt>();
  for (const a of attempts.slice().sort((x, y) => (x.completed_at ?? '').localeCompare(y.completed_at ?? '') || x.id - y.id)) {
    latest.set(surveyKey(a), a);
  }
  return Array.from(latest.values()).sort((x, y) => phaseOfAttempt(x) - phaseOfAttempt(y) || Number(x.survey ?? 0) - Number(y.survey ?? 0));
}

/** Weighted by the number of questions, like the combined report and the dashboard. */
function totalOf(attempts: DashAttempt[]): CycleTotal {
  const weight = (a: DashAttempt) => a.total_questions || 1;
  const sum = attempts.reduce((s, a) => s + (a.total_score ?? 0) * weight(a), 0);
  const score = Math.round(sum / attempts.reduce((s, a) => s + weight(a), 0));
  return { score, grade: gradeOf(score) };
}

function percentages(attempts: DashAttempt[]): Map<string, { name: string; pct: number | null }> {
  const out = new Map<string, { name: string; pct: number | null }>();
  for (const a of attempts) {
    for (const c of a.category_scores ?? []) {
      out.set(`${surveyKey(a)}:${c.key ?? c.name}`, { name: c.name, pct: categoryAvailable(c) ? Math.round(c.percentage) : null });
    }
  }
  return out;
}

/** @param attemptsA @param attemptsB the completed assessments of each cycle */
export function compareCycles(attemptsA: DashAttempt[], attemptsB: DashAttempt[]): CycleComparison {
  const a = latestPerSurvey(attemptsA);
  const b = latestPerSurvey(attemptsB);
  const inA = new Set(a.map(surveyKey));
  const inB = new Set(b.map(surveyKey));
  const common = a.filter((x) => inB.has(surveyKey(x)));

  let total: CycleComparison['total'] = null;
  if (common.length > 0) {
    const ta = totalOf(common);
    const tb = totalOf(b.filter((x) => inA.has(surveyKey(x))));
    total = { a: ta, b: tb, diff: tb.score - ta.score };
  }

  const pa = percentages(a);
  const pb = percentages(b);
  // The assessments that can be compared come first.
  const order = [...common, ...b.filter((x) => inA.has(surveyKey(x))), ...a, ...b];
  const keys = Array.from(new Set(order.flatMap((x) => (x.category_scores ?? []).map((c) => `${surveyKey(x)}:${c.key ?? c.name}`))));
  const categories = keys.map((key) => {
    const x = pa.get(key)?.pct ?? null;
    const y = pb.get(key)?.pct ?? null;
    return { key, name: pb.get(key)?.name ?? pa.get(key)?.name ?? key, a: x, b: y, diff: x !== null && y !== null ? y - x : null };
  });

  return { total, common, onlyA: a.filter((x) => !inB.has(surveyKey(x))), onlyB: b.filter((x) => !inA.has(surveyKey(x))), categories };
}

/** "Governance, Environment"; a sector assessment by its own name, because there are several. */
export function assessmentNames(attempts: DashAttempt[], lang: string): string {
  return attempts.map((a) => {
    const num = phaseOfAttempt(a);
    const phase = num < 5 ? PHASES.find((p) => p.num === num) : undefined;
    return phase ? phase[lang === 'tr' ? 'tr' : 'en'] : surveyLabel(a, lang);
  }).join(', ');
}
