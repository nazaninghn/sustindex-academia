/* ─── Shared questionnaire types ─────────────────────────── */
/* CO-2: Extracted from app/questionnaire/[id]/page.tsx      */

export interface Choice {
  id: number;
  text: string;
  text_en?: string;
  text_tr?: string;
  score: number;
  order: number;
  /** Selecting it shows the follow-up of the question */
  opens_follow_up?: boolean;
}

export interface NumericalThreshold {
  /** Human-readable range label, e.g. "≥ 4 toplantı" or "0–1" */
  range?: string;
  /** Legacy numeric bounds (kept for backward compat) */
  min?: number | null;
  max?: number | null;
  score: number;
}

export interface Question {
  id: number;
  text: string;
  text_en?: string;
  text_tr?: string;
  category: number;
  category_name: string;
  category_name_en?: string;
  category_name_tr?: string;
  order: number;
  allow_multiple: boolean;
  question_type: string;   // 'binary' | 'single' | 'multi' | 'numerical' | 'text' | 'choice' | 'mixed'
  choices: Choice[];
  attachment?: string;
  // v5 fields
  criterion_code?: string;
  layer?: string;          // 'GATE' | 'P' | 'I' | 'M' | 'R' | 'CONDITIONAL'
  is_gate?: boolean;
  /** What "No" at a gate means for the points of its criterion */
  gate_no_effect?: 'skip' | 'zero' | 'full';
  /** false: the question has to be answered, N/A is not offered */
  allow_not_applicable?: boolean;
  numerical_thresholds?: NumericalThreshold[] | null;
  /** Numbers outside these limits are refused; null = no limit */
  numerical_min?: string | null;
  numerical_max?: string | null;
  conditional_on_question?: number | null;
  conditional_on_min_score?: number;
  conditional_on_min_value?: string | null;
  /** Who should answer this follow-up, in the requested language */
  condition_note?: string;
  bonus_points?: number;
  /** Extra points for attaching the expected supporting document (master bank "📎 Belge (+N pt)") */
  document_bonus_points?: number;
  /** The expected document, in the requested language */
  document_bonus_label?: string;
}

/** GRI phase with localised display label (lang-dependent, built in useQuestionnaire) */
export interface GriPhase {
  match: string;
  num: 1 | 2 | 3 | 4;
  label: string;
}

/** Question index range + IDs for a single GRI phase */
export interface PhaseBoundary {
  start: number;
  end: number;
  qIds: number[];
}

/** One questionnaire chapter (category) for the navigation rail. */
export interface ChapterInfo {
  key: string;
  label: string;
  phaseNum: number;
  /** index (into the full questions array) of the chapter's first visible question */
  firstIdx: number;
  /** index of the first unanswered visible question, or -1 when the chapter is complete */
  firstOpenIdx: number;
  total: number;
  answered: number;
  /** indexes (into the full questions array) of the chapter's visible questions, in order */
  idxs: number[];
}
