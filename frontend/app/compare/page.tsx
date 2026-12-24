'use client';
/* Compare page — side-by-side score comparison between two assessment cycles.
   Fetches all completed attempts, groups by cycle_name, lets the user pick
   two cycles from dropdowns, then renders a category-level diff table.       */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import LoadError from '@/components/LoadError';
import { useAuth } from '@/lib/auth';
import { useLang } from '@/lib/i18n';
import { attemptAPI } from '@/lib/api';
import { assessmentNames, compareCycles } from '@/lib/compare-cycles';
import type { DashAttempt } from '@/lib/dashboard-data';
import { gradeColor, scoreColor, textColor } from '@/lib/utils';

/* ─── Helpers ────────────────────────────────────────────── */
function diffColor(d: number): string {
  if (d > 0) return 'var(--olive-deep)';
  if (d < 0) return 'var(--danger)';
  return 'var(--ink-3)';
}
function diffArrow(d: number): string {
  if (d > 0) return '↑';
  if (d < 0) return '↓';
  return '—';
}

/* ═══════════════════════════════════════════════════════════
   Compare Page
   ═══════════════════════════════════════════════════════════ */
export default function ComparePage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { lang } = useLang();

  const [attempts,  setAttempts]  = useState<DashAttempt[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [failed,    setFailed]    = useState(false);
  const [tries,     setTries]     = useState(0);   // "Try again" asks once more
  const [cycleA,    setCycleA]    = useState('');
  const [cycleB,    setCycleB]    = useState('');

  const tr = (en: string, tr: string) => lang === 'tr' ? tr : en;

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setFailed(false);
    (async () => {
      try {
        const data = await attemptAPI.getMyAttempts();
        if (!active) return;
        const list: DashAttempt[] = Array.isArray(data) ? data
          : Array.isArray(data?.results) ? data.results : [];
        // Questionnaires made in the admin have their own score; they are not part of a cycle's GRI score.
        setAttempts(list.filter(a => a.is_completed && !a.is_custom));
      } catch { if (active) setFailed(true); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [user, lang, tries]);   // category names come in the UI language

  /* Build unique, sorted cycle name list from completed attempts */
  const cycleNames = useMemo(() => {
    const names = Array.from(new Set(
      attempts.map(a => a.cycle_name || tr('(unnamed)', '(isimsiz)')).filter(Boolean)
    )).sort();
    return names;
  }, [attempts, lang]);

  const comparison = useMemo(() => {
    if (!cycleA || !cycleB) return null;
    const of = (name: string) => attempts.filter(a => (a.cycle_name || tr('(unnamed)', '(isimsiz)')) === name);
    return compareCycles(of(cycleA), of(cycleB));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempts, cycleA, cycleB, lang]);
  const total = comparison?.total ?? null;

  /* ── Loading / auth guard ── */
  if (authLoading || loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: 'var(--ink-4)', letterSpacing: '0.12em' }}>
          {tr('Loading…', 'Yükleniyor…')}
        </span>
      </div>
    );
  }

  const selectStyle: React.CSSProperties = {
    fontFamily: "'IBM Plex Sans', sans-serif",
    fontSize: 13, padding: '8px 12px',
    border: '1px solid var(--line)', borderRadius: 4,
    background: 'var(--cream)', color: 'var(--ink)',
    minWidth: 200, maxWidth: '100%', textOverflow: 'ellipsis', cursor: 'pointer', outline: 'none',
  };

  return (
    <div style={{ background: 'var(--cream)', minHeight: '100vh' }}>
      <AppNav />

      <main className="wrap" style={{ paddingTop: 40, paddingBottom: 80, maxWidth: 900 }}>

        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <Link href="/history" style={{ textDecoration: 'none' }}>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: 'var(--ink-4)', letterSpacing: '0.1em' }}>
              ← {tr('Back to History', 'Geçmişe Dön')}
            </span>
          </Link>
          <h1 style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 600, fontSize: 22, color: 'var(--ink)', marginTop: 12, marginBottom: 4 }}>
            {tr('Cycle Comparison', 'Dönem Karşılaştırma')}
          </h1>
          <p style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 13, color: 'var(--ink-3)' }}>
            {tr(
              'Select two completed assessment cycles to compare scores side-by-side.',
              'Puanları karşılaştırmak için iki tamamlanmış değerlendirme dönemi seçin.',
            )}
          </p>
        </div>

        {failed && (
          <LoadError
            message={tr('Your assessments could not be loaded.', 'Değerlendirmeleriniz yüklenemedi.')}
            onRetry={() => { setLoading(true); setTries(n => n + 1); }}
          />
        )}

        {!failed && cycleNames.length < 2 && (
          <div style={{ padding: '32px 24px', textAlign: 'center', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8 }}>
            <p style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 14, color: 'var(--ink-3)' }}>
              {tr(
                'You need at least two completed assessment cycles to compare. Complete more assessments to unlock this feature.',
                'Karşılaştırma yapabilmek için en az iki tamamlanmış değerlendirme dönemine ihtiyacınız var.',
              )}
            </p>
            <Link href="/surveys" className="btn btn-primary" style={{ marginTop: 16 }}>
              {tr('Start an Assessment', 'Değerlendirme Başlat')}
            </Link>
          </div>
        )}

        {!failed && cycleNames.length >= 2 && (
          <>
            {/* Cycle selectors */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginBottom: 36 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: '100%' }}>
                <label htmlFor="cycle-a" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                  {tr('Cycle A (baseline)', 'Dönem A (baz)')}
                </label>
                <select
                  id="cycle-a"
                  value={cycleA}
                  onChange={e => setCycleA(e.target.value)}
                  style={selectStyle}
                >
                  <option value="">{tr('— Select cycle —', '— Dönem seçin —')}</option>
                  {cycleNames.map(n => (
                    <option key={n} value={n} disabled={n === cycleB}>{n}</option>
                  ))}
                </select>
              </div>

              <div style={{ paddingTop: 22, fontFamily: "'IBM Plex Mono', monospace", fontSize: 16, color: 'var(--ink-3)' }}>vs</div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: '100%' }}>
                <label htmlFor="cycle-b" style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                  {tr('Cycle B (comparison)', 'Dönem B (karşılaştırma)')}
                </label>
                <select
                  id="cycle-b"
                  value={cycleB}
                  onChange={e => setCycleB(e.target.value)}
                  style={selectStyle}
                >
                  <option value="">{tr('— Select cycle —', '— Dönem seçin —')}</option>
                  {cycleNames.map(n => (
                    <option key={n} value={n} disabled={n === cycleA}>{n}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Results */}
            {comparison && (
              <>
                {/* Overall score card */}
                {total && <div className="cmp-total" style={{
                  display: 'grid', gridTemplateColumns: '1fr auto 1fr',
                  gap: 0, marginBottom: 12,
                  border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden',
                }}>
                  {/* Cycle A */}
                  <div style={{ padding: '28px 24px', textAlign: 'center', background: 'var(--surface)' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 8 }}>
                      {cycleA}
                    </div>
                    <div style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300, fontSize: 52, color: 'var(--ink)', lineHeight: 1, letterSpacing: '-2px' }}>
                      {total.a.score}
                    </div>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontWeight: 700, fontSize: 18, color: textColor(gradeColor(total.a.grade)), marginTop: 6 }}>
                      {total.a.grade}
                    </div>
                  </div>

                  {/* Delta */}
                  <div style={{ padding: '28px 20px', textAlign: 'center', background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: 90 }}>
                    <div style={{
                      fontFamily: "'IBM Plex Sans', sans-serif",
                      fontWeight: 600, fontSize: 28,
                      color: diffColor(total.diff),
                    }}>
                      {total.diff > 0 ? '+' : ''}{total.diff}
                    </div>
                    <div style={{ fontSize: 22, color: diffColor(total.diff), marginTop: 2 }}>
                      {diffArrow(total.diff)}
                    </div>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.1em', marginTop: 6, textTransform: 'uppercase' }}>
                      {tr('overall', 'toplam')}
                    </div>
                  </div>

                  {/* Cycle B */}
                  <div style={{ padding: '28px 24px', textAlign: 'center', background: 'var(--surface)' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 8 }}>
                      {cycleB}
                    </div>
                    <div style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300, fontSize: 52, color: 'var(--ink)', lineHeight: 1, letterSpacing: '-2px' }}>
                      {total.b.score}
                    </div>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontWeight: 700, fontSize: 18, color: textColor(gradeColor(total.b.grade)), marginTop: 6 }}>
                      {total.b.grade}
                    </div>
                  </div>
                </div>}

                {/* What the totals are made of */}
                <div className="cmp-note" style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 32 }}>
                  <p>
                    {total
                      ? tr(
                          `The overall score covers the assessments completed in both cycles: ${assessmentNames(comparison.common, lang)}.`,
                          `Toplam puan, iki dönemde de tamamlanan değerlendirmelerden hesaplanır: ${assessmentNames(comparison.common, lang)}.`,
                        )
                      : tr(
                          'No assessment was completed in both cycles, so there is no overall score to compare.',
                          'İki dönemde de tamamlanmış ortak bir değerlendirme yok; bu yüzden toplam puan karşılaştırılamaz.',
                        )}
                  </p>
                  {[{ cycle: cycleA, only: comparison.onlyA }, { cycle: cycleB, only: comparison.onlyB }].map(({ cycle, only }) => only.length > 0 && (
                    <p key={cycle}>
                      {tr(`Only in ${cycle}: `, `Yalnızca ${cycle} döneminde: `)}{assessmentNames(only, lang)}.
                    </p>
                  ))}
                </div>

                {/* Category breakdown table */}
                {comparison.categories.length > 0 && (
                  <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
                    {/* Table header */}
                    <div className="cmp-row" style={{
                      padding: '10px 20px', borderBottom: '1px solid var(--line)',
                      background: 'var(--surface)',
                    }}>
                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                        {tr('Category', 'Kategori')}
                      </span>
                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textAlign: 'right' }}>A %</span>
                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textAlign: 'center' }}>Δ</span>
                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.12em', textAlign: 'right' }}>B %</span>
                    </div>

                    {/* Rows */}
                    {comparison.categories.map((cat, idx) => {
                      const d = cat.diff ?? 0;
                      const isLast = idx === comparison.categories.length - 1;
                      return (
                        <div
                          key={cat.key}
                          className="cmp-row"
                          style={{
                            padding: '14px 20px',
                            borderBottom: isLast ? 'none' : '1px solid var(--line-soft)',
                            alignItems: 'center',
                            background: idx % 2 === 0 ? 'var(--cream)' : 'var(--surface)',
                          }}
                        >
                          {/* Category name */}
                          <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 13, color: 'var(--ink-2)' }}>
                            {cat.name}
                          </span>

                          {/* Score A */}
                          <div style={{ textAlign: 'right' }}>
                            {cat.a != null ? (
                              <>
                                <div style={{ height: 3, background: 'var(--line)', borderRadius: 2, marginBottom: 4 }}>
                                  <div style={{ width: `${Math.min(cat.a, 100)}%`, height: '100%', background: scoreColor(cat.a), borderRadius: 2 }} />
                                </div>
                                <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 600, fontSize: 13, color: 'var(--ink-2)' }}>
                                  {cat.a}
                                </span>
                              </>
                            ) : <span style={{ color: 'var(--ink-4)', fontSize: 12 }}>—</span>}
                          </div>

                          {/* Diff */}
                          <div style={{ textAlign: 'center' }}>
                            {cat.diff != null ? (
                              <span style={{
                                fontFamily: "'IBM Plex Mono', monospace",
                                fontSize: 12, fontWeight: 600,
                                color: diffColor(d),
                              }}>
                                {d > 0 ? '+' : ''}{d} {diffArrow(d)}
                              </span>
                            ) : <span style={{ color: 'var(--ink-4)', fontSize: 12 }}>—</span>}
                          </div>

                          {/* Score B */}
                          <div style={{ textAlign: 'right' }}>
                            {cat.b != null ? (
                              <>
                                <div style={{ height: 3, background: 'var(--line)', borderRadius: 2, marginBottom: 4 }}>
                                  <div style={{ width: `${Math.min(cat.b, 100)}%`, height: '100%', background: scoreColor(cat.b), borderRadius: 2 }} />
                                </div>
                                <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 600, fontSize: 13, color: 'var(--ink-2)' }}>
                                  {cat.b}
                                </span>
                              </>
                            ) : <span style={{ color: 'var(--ink-4)', fontSize: 12 }}>—</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Legend of the difference column (the bars are coloured by their own percentage) */}
                <div style={{ display: 'flex', gap: 20, marginTop: 20, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: 'var(--ink-3)' }}>Δ</span>
                  {[
                    { color: 'var(--olive-deep)', label: tr('Improvement', 'İyileşme') },
                    { color: 'var(--danger)',     label: tr('Regression',  'Gerileme') },
                    { color: 'var(--ink-3)',      label: tr('No change',   'Değişim yok') },
                  ].map(item => (
                    <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.color, display: 'inline-block' }} />
                      <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--ink-3)' }}>{item.label}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Prompt to select both */}
            {!comparison && (cycleA || cycleB) && (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-4)', fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 13 }}>
                {tr('Select both cycles to see the comparison.', 'Karşılaştırmayı görmek için her iki dönemi de seçin.')}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
