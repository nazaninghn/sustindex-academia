/* ─── Shared questionnaire utilities ────────────────────── */
/* CO-2: Extracted from app/questionnaire/[id]/page.tsx     */

import { localText } from '@/lib/questionnaire-answers';

/** Letter labels for choice options A–J */
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

/**
 * Stable phase-matching definitions — no lang dependency, safe as module constant.
 * Display labels are lang-dependent and are generated in useQuestionnaire.
 */
export const GRI_PHASE_DEFS = [
  { match: 'Foundation',          num: 1 as const },
  { match: 'General Disclosures', num: 2 as const },
  { match: 'Material Topics',     num: 3 as const },
  { match: 'Sector',              num: 4 as const },
] as const;

/** Resolve the localised text field of a translatable object.
 *
 * Priority:
 *  1. Dedicated text_tr / text_en field
 *  2. The main `text` field
 *
 * Only a legacy two-language pair such as "Evet / Yes" is split; a " / "
 * inside one language ("CEO / çalışan ücret oranı", "Hayır / Uygulanamaz")
 * is kept, so question and option texts are never cut short.
 * See splitBilingual in lib/questionnaire-answers.ts.
 */
export function loc(
  obj: { text?: string; text_en?: string; text_tr?: string },
  lang: string
): string {
  return localText(obj, lang);
}

/**
 * Strip internal catalogue codes that the import command embeds in the
 * stored question text so they never reach the end user:
 *   - Leading  "[GRI2-18-I]  "  →  removed  (core GRI codes)
 *   - Leading  "[RET-02]  "    →  removed  (sector codes: RET, AG, EN, MFG, …)
 *   - Trailing "  [Implementation]" / "[Results]" / "[Policy]" / "[Measurement]" → removed
 *
 * Works for both plain-text storage and CKEditor HTML (handles <p>/<div> wrappers).
 */
export function cleanQuestionText(raw: string): string {
  if (!raw) return raw;
  const CODE_PREFIX = /\[(?:GRI[^\]]*|[A-Z]{1,6}-\d+)\]/i;
  return raw
    // HTML: strip code after opening block tag  <p>[RET-02]  →  <p>
    .replace(new RegExp(`(<(?:p|div|span)[^>]*>)\\s*${CODE_PREFIX.source}\\s*`, 'gi'), '$1')
    // Plain text: strip code at start of string
    .replace(new RegExp(`^${CODE_PREFIX.source}\\s*`, 'i'), '')
    // HTML: strip layer tag before closing block tag   [Implementation]</p>  →  </p>
    .replace(/\s*\[(?:Policy|Implementation|Measurement|Results)\]\s*(<\/(?:p|div|span)>)/gi, '$1')
    // Plain text: strip layer tag at end of string
    .replace(/\s*\[(?:Policy|Implementation|Measurement|Results)\]\s*$/i, '')
    .trim();
}

/** Inline SVG paperclip icon used in evidence upload UI and attachment links */
export function PaperclipIcon() {
  return (
    <svg
      width="13" height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21.44 11.05L12.25 20.24a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66L9.42 17.41a2 2 0 01-2.83-2.83l8.49-8.48" />
    </svg>
  );
}
