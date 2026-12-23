/* Report calculations.
 *
 * Pure functions (no React, no I/O) behind app/results/[id] and
 * app/results/combined. Covered by tests/combined-report.test.mjs.
 */

export interface ReportRecommendation {
  category: string;
  /** Only in the combined report. */
  phase?: string;
  priority: string;
  title?: string;
  score_pct?: number;
}

export type MergedRecommendation<T> = T & {
  categories: string[];
  phases: string[];
  /** The categories with their scores, lowest first. */
  applies_to: { category: string; score_pct?: number }[];
};

/** Address of the combined report of one assessment cycle ("" is the cycle without a name). */
export const combinedReportHref = (cycle: string) => `/results/combined?cycle=${encodeURIComponent(cycle)}`;

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };
const rank = (p: string | undefined) => PRIORITY_ORDER[p?.toLowerCase() ?? 'low'] ?? 2;

/**
 * One card per action. The backend picks recommendations by category type and
 * score band, so many criteria get the same text; listing it once with all its
 * categories and phases keeps the action plan readable.
 * The card keeps the highest priority and the lowest score of its categories.
 */
export function mergeRecommendations<T extends ReportRecommendation>(recs: T[]): MergedRecommendation<T>[] {
  const byTitle = new Map<string, MergedRecommendation<T>>();
  for (const r of recs) {
    const key = r.title || r.category;
    const seen = byTitle.get(key);
    if (!seen) {
      byTitle.set(key, {
        ...r, categories: [r.category], phases: r.phase ? [r.phase] : [],
        applies_to: [{ category: r.category, score_pct: r.score_pct }],
      });
      continue;
    }
    if (!seen.categories.includes(r.category)) {
      seen.categories.push(r.category);
      seen.applies_to.push({ category: r.category, score_pct: r.score_pct });
    }
    if (r.phase && !seen.phases.includes(r.phase)) seen.phases.push(r.phase);
    if (rank(r.priority) < rank(seen.priority)) seen.priority = r.priority;
    if (r.score_pct !== undefined && (seen.score_pct === undefined || r.score_pct < seen.score_pct)) seen.score_pct = r.score_pct;
  }
  const merged = Array.from(byTitle.values());
  for (const m of merged) m.applies_to.sort((a, b) => (a.score_pct ?? 100) - (b.score_pct ?? 100));
  return merged.sort((a, b) =>
    rank(a.priority) - rank(b.priority) || (a.score_pct ?? 100) - (b.score_pct ?? 100));
}

/** "A · B · C +2": the first names of a list, and how many more there are. */
export function shortList(names: string[], max = 3): string {
  const shown = names.slice(0, max).join(' · ');
  return names.length > max ? `${shown} +${names.length - max}` : shown;
}

export interface IndexStatus {
  /** 'covered': assessed; 'unscored': no question of it counted (all N/A); 'pending': phase not completed */
  state: 'covered' | 'unscored' | 'pending';
  pct: number | null;
}

/** Status of one criterion in the GRI content index. */
export function indexStatus(
  categories: { key: string; percentage: number; max_score: number }[] | null | undefined,
  code: string,
): IndexStatus {
  const cat = categories?.find((c) => c.key === code);
  if (!cat) return { state: 'pending', pct: null };
  if (!(cat.max_score > 0)) return { state: 'unscored', pct: null };
  return { state: 'covered', pct: Math.round(cat.percentage) };
}
