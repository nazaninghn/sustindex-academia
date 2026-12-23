/**
 * Shared utilities — import from here, not from individual pages.
 */

/* ─── HTML Sanitizer (XSS protection for CKEditor content) ── */
// Fix MEDIUM: import DOMPurify at module level. The SSR guard (typeof window)
// prevents it from running on Node.js — consistent with courses/[id]/page.tsx.
import DOMPurify from 'dompurify';

export function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';
  // Server-side: DOMPurify requires a DOM; return plain text stripped of tags.
  if (typeof window === 'undefined') {
    return dirty.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'a', 'code', 'pre', 'blockquote'],
    ALLOWED_ATTR: ['href', 'target', 'rel'],
    FORCE_BODY: false,
  });
}

/* ─── The same content as plain text, for places with no room for formatting (cards) ── */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  let text = html.replace(/<[^>]*>/g, ' ');
  if (typeof window !== 'undefined') {
    // A parsed document is inert: nothing in it is loaded or run.
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    body.querySelectorAll('script, style').forEach((el) => el.remove());
    body.querySelectorAll('p, div, li, br, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th').forEach((el) => el.after(' '));
    text = body.textContent ?? '';
  }
  return text.replace(/\s+/g, ' ').trim();
}

/* ─── Fields for a user name or an address ───────────────── */
// A phone otherwise writes the first letter in capitals and "corrects" the rest.
export const NAME_FIELD = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } as const;

/* ─── Grade colour (single source of truth) ─────────────── */
export function gradeColor(g: string | null | undefined): string {
  if (!g) return 'var(--ink-3)';
  if (g.startsWith('A')) return 'var(--olive-deep)';
  // Fix: use CSS variable instead of hardcoded hex — consistent with all other color usage.
  if (g.startsWith('B')) return 'var(--olive)';
  if (g.startsWith('C')) return 'var(--amber)';
  return 'var(--danger)';
}

/* ─── Colour of a percentage (bars of the result and compare pages) ── */
export function scoreColor(pct: number): string {
  if (pct >= 80) return 'var(--olive-deep)';
  if (pct >= 60) return '#4a7c6f';
  if (pct >= 40) return 'var(--amber)';
  if (pct >= 20) return '#e07b39';
  return 'var(--danger)';
}

/* ─── The same colour for letters: a bar may be lighter than a text ── */
const TEXT_COLOR: Record<string, string> = {
  'var(--olive)': 'var(--olive-text)',
  'var(--amber)': 'var(--amber-text)',
  '#e07b39':      'var(--orange-text)',
  '#4a7c6f':      'var(--teal-text)',
};
export function textColor(color: string): string {
  return TEXT_COLOR[color] ?? color;
}

/* ─── High / Medium / Low label (priority, effort) ──────── */
export function levelLabel(level: string, lang: string): string {
  const tr: Record<string, string> = { High: 'Yüksek', Medium: 'Orta', Low: 'Düşük' };
  return lang === 'tr' ? tr[level] ?? level : level;
}

/* ─── Priority colour (recommendations) ─────────────────── */
export function priorityColor(p: string | null | undefined): string {
  const lp = p?.toLowerCase() ?? '';
  if (lp.includes('high') || lp.includes('yüksek')) return 'var(--danger)';
  if (lp.includes('med')  || lp.includes('orta'))   return 'var(--amber)';
  return 'var(--olive-deep)';
}

/* ─── Format file size ───────────────────────────────────── */
export function formatBytes(bytes: number): string {
  if (bytes < 1024)             return `${bytes} B`;
  if (bytes < 1024 * 1024)      return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ─── Pad number to 2 digits ─────────────────────────────── */
export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
