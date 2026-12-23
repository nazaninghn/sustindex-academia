'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { attemptAPI } from '@/lib/api';
import { categoryAvailable, isInProgress } from '@/lib/dashboard-data';
import { surveyLabel } from '@/lib/survey-names';
import { matchesSearch } from '@/lib/text-search';
import { gradeColor, textColor } from '@/lib/utils';
import AppNav from '@/components/AppNav';
import ConfirmDelete from '@/components/ConfirmDelete';
import { useLang } from '@/lib/i18n';
import { Icon } from '@/components/shared';
import { CategoryScore } from '@/lib/types';
import ScoreTrendChart from '@/components/ScoreTrendChart';

interface BookmarkedQuestion {
  id: number;
  text: string;
  text_tr: string;
  text_en: string;
  criterion_code: string;
  order: number;
}

interface Attempt {
  id: number;
  user: number;                 // staff get everyone's assessments, and can delete only their own
  survey_name: string;
  survey_name_tr?: string | null;
  survey_name_en?: string | null;
  is_custom?: boolean;          // made in the admin: scored on its own, not part of the GRI score
  completed_at: string | null;  // M3: nullable — not set until the attempt is completed
  started_at: string;
  is_completed: boolean;
  total_score: number;
  overall_grade: string;
  category_scores: CategoryScore[];
  cycle_name: string;
  bookmarked_count: number;
  bookmarked_question_details: BookmarkedQuestion[];
}

export default function HistoryPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  // Fix R13-04: use only `t` — all strings now go through t() for consistent
  // bilingual i18n. Raw lang === 'tr' ? … : … ternaries have been removed.
  const { t, lang } = useLang();
  const [attempts,   setAttempts]   = useState<Attempt[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [loadError,  setLoadError]  = useState(false);
  const [filter,     setFilter]     = useState<'all' | 'completed' | 'in-progress'>('all');
  const [surveyFilter, setSurveyFilter] = useState<string>('all');
  const [cycleSearch,  setCycleSearch]  = useState('');
  const [dateFrom,   setDateFrom]   = useState('');
  const [dateTo,     setDateTo]     = useState('');
  // Which attempt's bookmark list is currently expanded (attempt.id → true)
  const [expandedBookmarks, setExpandedBookmarks] = useState<Set<number>>(new Set());
  // New-cycle modal
  const [showNewCycleModal, setShowNewCycleModal] = useState(false);
  const [newCycleName,      setNewCycleName]      = useState('');
  const [toDelete,   setToDelete]   = useState<Attempt | null>(null);
  const [deleted,    setDeleted]    = useState(false);
  const deletedNote = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      try {
        const data = await attemptAPI.getMyAttempts();
        if (!active) return;
        if (Array.isArray(data)) setAttempts(data);
        else if (data && Array.isArray(data.results)) setAttempts(data.results);
        else setAttempts([]);
      } catch {
        if (!active) return;
        setLoadError(true);
        setAttempts([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [user, lang]);   // category names come in the UI language

  // The deleted row had the focus; an effect, because the open dialog blocks the page behind it.
  useEffect(() => { if (deleted) deletedNote.current?.focus({ preventScroll: true }); }, [deleted]);

  if (authLoading || loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: 'var(--ink-3)', letterSpacing: '0.1em' }}>
          {t('t_loading_auth')}
        </span>
      </div>
    );
  }

  if (!user) return null;

  /* ── Load error ── */
  if (loadError) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)' }}>
        <AppNav />
        <main className="wrap" style={{ padding: '64px 32px', textAlign: 'center' }}>
          <div style={{ background: '#FFF5F3', border: '1px solid var(--danger)', padding: '18px 24px', display: 'inline-block' }}>
            <p style={{ fontSize: 13, color: 'var(--danger)' }}>
              {t('hist_load_error')}
            </p>
          </div>
        </main>
      </div>
    );
  }

  const completed  = attempts.filter((a) => a.is_completed);
  const inProgress = attempts.filter(isInProgress);
  const griCompleted = completed.filter((a) => !a.is_custom);
  const avgScore   = griCompleted.length > 0
    ? Math.round(griCompleted.reduce((s, a) => s + a.total_score, 0) / griCompleted.length)
    : 0;

  // All unique survey names for the survey filter dropdown
  const surveyNames = Array.from(new Map(attempts.map((a) => [a.survey_name, surveyLabel(a, lang)])))
    .sort(([, a], [, b]) => a.localeCompare(b, lang));
  // All unique, non-empty cycle names — sorted alphabetically for the search dropdown
  const cycleNames  = Array.from(new Set(
    attempts.map((a) => a.cycle_name || '').filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, lang));

  const visible = attempts.filter((a) => {
    if (filter === 'completed')   { if (!a.is_completed)  return false; }
    if (filter === 'in-progress') { if (!isInProgress(a)) return false; }
    if (surveyFilter !== 'all' && a.survey_name !== surveyFilter) return false;
    // Cycle name search: substring match, case-insensitive
    if (!matchesSearch(cycleSearch, [a.cycle_name])) return false;
    if (dateFrom) {
      const from = new Date(dateFrom).setHours(0, 0, 0, 0);
      const date = new Date(a.started_at).setHours(0, 0, 0, 0);
      if (date < from) return false;
    }
    if (dateTo) {
      const to   = new Date(dateTo).setHours(23, 59, 59, 999);
      const date = new Date(a.started_at).getTime();
      if (date > to) return false;
    }
    return true;
  });

  const deleteAttempt = async (attempt: Attempt) => {
    await attemptAPI.deleteAttempt(attempt.id);
    try { localStorage.removeItem(`sx_bookmarks_${attempt.id}`); } catch { /* storage unavailable */ }
    // The filters could be hidden once nothing matches them any more.
    if (visible.length === 1) { setSurveyFilter('all'); setCycleSearch(''); setDateFrom(''); setDateTo(''); }
    setAttempts((prev) => prev.filter((a) => a.id !== attempt.id));
    setDeleted(true);
    setToDelete(null);
  };
  const deleteButton = (attempt: Attempt) => attempt.user === user.id && (
    <button
      type="button"
      className="btn btn-remove btn-sm"
      aria-label={`${t('hist_delete')}: ${[surveyLabel(attempt, lang), attempt.cycle_name].filter(Boolean).join(' · ')}`}
      onClick={() => { setDeleted(false); setToDelete(attempt); }}
    >
      {t('hist_delete')}
    </button>
  );

  return (
    <div style={{ background: 'var(--cream)', minHeight: '100vh' }}>
      <AppNav />

      <main className="wrap" style={{ padding: '36px 32px 80px' }}>

        {/* Page header */}
        <div style={{ marginBottom: 40 }}>
          <Link href="/dashboard" style={{ textDecoration: 'none' }}>
            <span style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 11, color: 'var(--ink-4)', letterSpacing: '0.08em',
              display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer',
            }}>
              ← {t('course_back_dash')}
            </span>
          </Link>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 14 }}>
            <div>
              <h1 style={{ fontSize: 36, fontWeight: 400, letterSpacing: '-0.025em', lineHeight: 1.05, marginBottom: 6 }}>
                {t('hist_title_1')}{' '}
                <em style={{ fontStyle: 'italic', color: 'var(--olive-deep)', fontWeight: 500 }}>
                  {t('hist_title_2')}
                </em>
              </h1>
              <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.6 }}>
                {t('hist_desc')}
              </p>
            </div>
            {/* Header action buttons */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0, alignSelf: 'center' }}>
              {/* Compare button — visible when 2+ completed cycles exist */}
              {Array.from(new Set(griCompleted.map(a => a.cycle_name).filter(Boolean))).length >= 2 && (
                <Link href="/compare" style={{ textDecoration: 'none' }}>
                  <button className="btn btn-outline btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    ⇄ {lang === 'tr' ? 'Dönem Karşılaştır' : 'Compare Cycles'}
                  </button>
                </Link>
              )}
              {/* New Assessment — always visible */}
              <button
                className="btn btn-primary btn-sm"
                onClick={() => { setNewCycleName(''); setShowNewCycleModal(true); }}
                style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
              >
                + {lang === 'tr' ? 'Yeni Değerlendirme' : 'New Assessment'}
              </button>
            </div>
          </div>
        </div>

        {/* Stats strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 32 }}>
          {[
            { label: t('hist_stat_total'),       value: attempts.length },
            { label: t('hist_stat_completed'),   value: completed.length },
            { label: t('hist_stat_in_progress'), value: inProgress.length },
            { label: griCompleted.length < completed.length ? `${t('hist_stat_avg')} (GRI)` : t('hist_stat_avg'), value: avgScore > 0 ? `${avgScore}%` : '—' },
          ].map(({ label, value }) => (
            <div key={label} style={{
              background: 'var(--paper)', border: '1px solid var(--line)',
              padding: '18px 20px',
            }}>
              <div style={{
                fontFamily: "'IBM Plex Sans', sans-serif",
                fontWeight: 300, fontSize: 28,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
                marginBottom: 4,
              }}>{value}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', letterSpacing: '0.04em', textTransform: 'uppercase', fontWeight: 500 }}>
                {label}
              </div>
            </div>
          ))}
        </div>

        {/* Score trend chart — shown when 2+ completed attempts exist */}
        {completed.length >= 2 && (
          <div style={{
            background: 'var(--paper)', border: '1px solid var(--line)',
            padding: '20px 24px', marginBottom: 20,
          }}>
            <div style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 10, color: 'var(--ink-4)',
              letterSpacing: '0.1em', textTransform: 'uppercase',
              marginBottom: 16,
            }}>
              {lang === 'tr' ? 'Skor Trendi' : 'Score Trend'}
            </div>
            <ScoreTrendChart attempts={completed} lang={lang} height={140} />
          </div>
        )}

        {/* Filter chips */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 18, paddingBottom: 14, borderBottom: '1px solid var(--line)',
        }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {([
              ['all',         t('courses_filter_all'),      attempts.length],
              ['completed',   t('hist_filter_completed'),   completed.length],
              ['in-progress', t('hist_filter_progress'),    inProgress.length],
            ] as [string, string, number][]).map(([k, l, count]) => (
              <button key={k} onClick={() => setFilter(k as typeof filter)} style={{
                padding: '6px 14px', borderRadius: 999,
                background: filter === k ? 'var(--ink)' : 'transparent',
                color: filter === k ? 'var(--cream)' : 'var(--ink-3)',
                border: 'none', cursor: 'pointer',
                fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 500, fontSize: 11.5,
                display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
                {l}
                <span style={{ fontSize: 10, fontFamily: "'IBM Plex Mono', monospace" }}>{count}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 11, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
              {visible.length} {t('courses_results')}
            </span>
            {griCompleted.length > 0 && (
              <Link href="/results/combined" style={{ textDecoration: 'none' }}>
                <button style={{
                  padding: '7px 16px',
                  background: 'var(--olive-deep)', color: '#fff',
                  border: 'none', cursor: 'pointer',
                  fontFamily: "'IBM Plex Sans', sans-serif",
                  fontWeight: 600, fontSize: 11.5,
                  letterSpacing: '0.02em',
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                }}>
                  📊 {lang === 'tr' ? 'Birleşik GRI Raporu' : 'Combined GRI Report'}
                </button>
              </Link>
            )}
          </div>
        </div>

        {/* Advanced filters row — cycle search + survey dropdown + date range */}
        {(surveyNames.length > 1 || cycleNames.length > 0) && (
          <div style={{
            display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center',
            marginBottom: 18, padding: '10px 14px',
            background: 'var(--paper)', border: '1px solid var(--line)',
          }}>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: 'var(--ink-4)', letterSpacing: '0.08em', textTransform: 'uppercase', flexShrink: 0 }}>
              {lang === 'tr' ? 'Filtre' : 'Filter'}
            </span>

            {/* Cycle name search input */}
            {cycleNames.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <label style={{ fontSize: 10.5, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace", flexShrink: 0 }}>
                  {lang === 'tr' ? 'Değerlendirme adı' : 'Assessment name'}
                </label>
                <input
                  type="search"
                  placeholder={lang === 'tr' ? 'Ara…' : 'Search…'}
                  value={cycleSearch}
                  onChange={(e) => setCycleSearch(e.target.value)}
                  style={{
                    padding: '4px 8px', fontSize: 11.5, border: '1px solid var(--line)',
                    background: 'var(--cream)', color: 'var(--ink)',
                    fontFamily: "'IBM Plex Sans', sans-serif", outline: 'none',
                    width: 160,
                  }}
                />
              </div>
            )}

            {/* Survey dropdown — only when multiple surveys exist */}
            {surveyNames.length > 1 && (
              <select
                aria-label={lang === 'tr' ? 'Ankete göre filtrele' : 'Filter by survey'}
                value={surveyFilter}
                onChange={(e) => setSurveyFilter(e.target.value)}
                style={{
                  padding: '5px 10px', fontSize: 11.5, border: '1px solid var(--line)',
                  background: 'var(--cream)', color: 'var(--ink)',
                  fontFamily: "'IBM Plex Sans', sans-serif", cursor: 'pointer',
                  outline: 'none',
                }}
              >
                <option value="all">{lang === 'tr' ? 'Tüm anketler' : 'All surveys'}</option>
                {surveyNames.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            )}

            {/* Date from */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label htmlFor="history-from" style={{ fontSize: 10.5, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
                {lang === 'tr' ? 'Başlangıç' : 'From'}
              </label>
              <input
                id="history-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                style={{
                  padding: '4px 8px', fontSize: 11.5, border: '1px solid var(--line)',
                  background: 'var(--cream)', color: 'var(--ink)',
                  fontFamily: "'IBM Plex Sans', sans-serif", outline: 'none',
                }}
              />
            </div>

            {/* Date to */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label htmlFor="history-to" style={{ fontSize: 10.5, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
                {lang === 'tr' ? 'Bitiş' : 'To'}
              </label>
              <input
                id="history-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                style={{
                  padding: '4px 8px', fontSize: 11.5, border: '1px solid var(--line)',
                  background: 'var(--cream)', color: 'var(--ink)',
                  fontFamily: "'IBM Plex Sans', sans-serif", outline: 'none',
                }}
              />
            </div>

            {/* Clear filters */}
            {(surveyFilter !== 'all' || cycleSearch.trim() || dateFrom || dateTo) && (
              <button
                onClick={() => { setSurveyFilter('all'); setCycleSearch(''); setDateFrom(''); setDateTo(''); }}
                style={{
                  padding: '4px 10px', background: 'transparent',
                  border: '1px solid var(--line)', cursor: 'pointer',
                  fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
                  color: 'var(--ink-3)', letterSpacing: '0.06em',
                }}
              >
                {lang === 'tr' ? '× Temizle' : '× Clear'}
              </button>
            )}

            <span style={{ marginLeft: 'auto', fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: 'var(--ink-4)' }}>
              {visible.length} {lang === 'tr' ? 'sonuç' : 'results'}
            </span>
          </div>
        )}

        <p ref={deletedNote} role="status" tabIndex={-1} className="cd-done">{deleted ? t('hist_deleted') : ''}</p>

        {/* Empty state */}
        {visible.length === 0 ? (
          <div style={{
            background: 'var(--paper)', border: '1px solid var(--line)',
            padding: '60px 40px', textAlign: 'center',
          }}>
            <p style={{ fontSize: 28, fontWeight: 300, letterSpacing: '-0.02em', marginBottom: 8 }}>0</p>
            <p style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 24 }}>
              {filter === 'all'
                ? t('hist_empty_all')
                : filter === 'completed'
                  ? t('hist_empty_completed')
                  : t('hist_empty_progress')}
            </p>
            <button
              className="btn btn-primary"
              onClick={() => { setNewCycleName(''); setShowNewCycleModal(true); }}
            >
              {t('hist_new_assessment')} <Icon.arrow />
            </button>
          </div>
        ) : (() => {
          // Group attempts by cycle_name preserving order of first appearance (most recent first)
          const cycleGroups: { name: string; attempts: Attempt[] }[] = [];
          const seen = new Set<string>();
          for (const a of visible) {
            const key = a.cycle_name || '';
            if (!seen.has(key)) {
              seen.add(key);
              cycleGroups.push({ name: key, attempts: [] });
            }
            cycleGroups.find(g => g.name === key)!.attempts.push(a);
          }

          return (
            <div>
              {cycleGroups.map((group) => (
                <div key={group.name} style={{ marginBottom: 32 }}>
                  {/* Cycle header */}
                  <div style={{
                    padding: '8px 0', marginBottom: 12,
                    borderBottom: '1px solid var(--line)',
                    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px',
                  }}>
                    <span style={{
                      fontFamily: "'IBM Plex Mono', monospace", fontSize: 9,
                      letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-4)',
                    }}>
                      {lang === 'tr' ? 'DÖNGÜ' : 'CYCLE'}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', minWidth: 0, overflowWrap: 'anywhere' }}>
                      {group.name || (lang === 'tr' ? 'Etiketlenmemiş' : 'Unlabeled')}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--ink-4)' }}>
                      · {group.attempts.length} {lang === 'tr' ? 'değerlendirme' : 'assessment(s)'}
                    </span>
                  </div>
                  {/* Attempts in this cycle */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {group.attempts.map((attempt) => (
                      <div key={attempt.id} style={{
                        background: 'var(--paper)', border: '1px solid var(--line)',
                        padding: 24, transition: 'border-color 0.15s',
                      }}
                        onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--ink-3)')}
                        onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--line)')}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24 }}>

                          {/* Left: info */}
                          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                              <div style={{ minWidth: 0 }}>
                                {attempt.cycle_name && (
                                  <div style={{
                                    fontFamily: "'IBM Plex Mono', monospace", fontSize: 9,
                                    color: 'var(--olive-deep)', letterSpacing: '0.12em',
                                    textTransform: 'uppercase', marginBottom: 3, overflowWrap: 'anywhere',
                                  }}>
                                    {attempt.cycle_name}
                                  </div>
                                )}
                                <h3 style={{ fontSize: 16, fontWeight: 500, letterSpacing: '-0.01em' }}>
                                  {surveyLabel(attempt, lang)}
                                </h3>
                              </div>
                              <span style={{
                                fontFamily: "'IBM Plex Mono', monospace",
                                fontSize: 9, letterSpacing: '0.1em', textTransform: 'uppercase',
                                padding: '2px 8px',
                                border: `1px solid ${attempt.is_completed ? 'var(--olive)' : isInProgress(attempt) ? 'var(--amber)' : 'var(--line)'}`,
                                color: attempt.is_completed ? 'var(--olive-deep)' : isInProgress(attempt) ? 'var(--amber-text)' : 'var(--ink-3)',
                                background: attempt.is_completed ? 'var(--olive-pale)' : isInProgress(attempt) ? 'rgba(217,148,68,0.08)' : 'transparent',
                              }}>
                                {attempt.is_completed ? t('hist_status_done') : isInProgress(attempt) ? t('hist_status_ongoing') : t('hist_status_replaced')}
                              </span>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, fontSize: 11.5, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace", alignItems: 'center' }}>
                              <span>{t('hist_started')} {new Date(attempt.started_at).toLocaleDateString()}</span>
                              {attempt.completed_at && (
                                <span>{t('hist_finished')} {new Date(attempt.completed_at).toLocaleDateString()}</span>
                              )}
                              {/* Bookmark toggle button */}
                              {(attempt.bookmarked_count ?? 0) > 0 && (
                                <button
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setExpandedBookmarks((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(attempt.id)) next.delete(attempt.id);
                                      else next.add(attempt.id);
                                      return next;
                                    });
                                  }}
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 5,
                                    padding: '3px 10px',
                                    background: expandedBookmarks.has(attempt.id)
                                      ? 'rgba(194,153,62,0.15)'
                                      : 'transparent',
                                    border: '1px solid var(--amber)',
                                    color: 'var(--amber-text)',
                                    fontSize: 10, letterSpacing: '0.06em',
                                    cursor: 'pointer', fontFamily: 'inherit',
                                  }}
                                >
                                  🔖 {attempt.bookmarked_count} {lang === 'tr' ? 'işaretli' : 'flagged'}
                                  <span aria-hidden="true" style={{ fontSize: 8 }}>
                                    {expandedBookmarks.has(attempt.id) ? '▲' : '▼'}
                                  </span>
                                </button>
                              )}
                            </div>

                            {/* Expandable flagged questions list */}
                            {expandedBookmarks.has(attempt.id) &&
                              (attempt.bookmarked_question_details ?? []).length > 0 && (
                              <div style={{
                                marginTop: 12, padding: '12px 14px',
                                background: 'rgba(194,153,62,0.06)',
                                border: '1px solid rgba(194,153,62,0.3)',
                                borderLeft: '3px solid var(--amber)',
                              }}>
                                <div style={{
                                  fontFamily: "'IBM Plex Mono', monospace",
                                  fontSize: 9, letterSpacing: '0.12em',
                                  textTransform: 'uppercase', color: 'var(--amber-text)',
                                  marginBottom: 10,
                                }}>
                                  🔖 {lang === 'tr' ? 'İnceleme için işaretlenen sorular' : 'Questions flagged for review'}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  {(attempt.bookmarked_question_details ?? []).map((bq) => {
                                    const qText = lang === 'tr'
                                      ? (bq.text_tr || bq.text)
                                      : (bq.text_en || bq.text);
                                    const truncated = qText.length > 100
                                      ? qText.slice(0, 100) + '…'
                                      : qText;
                                    return (
                                      <div key={bq.id} style={{
                                        display: 'flex', gap: 10, alignItems: 'flex-start',
                                      }}>
                                        {bq.criterion_code && (
                                          <span style={{
                                            fontFamily: "'IBM Plex Mono', monospace",
                                            fontSize: 9, color: 'var(--amber-text)',
                                            letterSpacing: '0.08em', whiteSpace: 'nowrap',
                                            marginTop: 1, minWidth: 36,
                                          }}>
                                            {bq.criterion_code}
                                          </span>
                                        )}
                                        <span style={{
                                          fontSize: 12, color: 'var(--ink-2)',
                                          lineHeight: 1.45,
                                        }}>
                                          {truncated}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Category scores */}
                            {attempt.is_completed && (attempt.category_scores?.length ?? 0) > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                                {attempt.category_scores.map((cat) => (
                                  <div key={cat.id} style={{ minWidth: 120 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                      <span style={{ fontSize: 10.5, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>
                                        {cat.name}
                                      </span>
                                      <span style={{ fontSize: 10.5, fontFamily: "'IBM Plex Mono', monospace", color: 'var(--ink-2)' }}>
                                        {categoryAvailable(cat) ? `${Math.round(cat.percentage)}%` : '—'}
                                      </span>
                                    </div>
                                    <div className="bar bar-olive">
                                      <span style={{ width: `${Math.min(cat.percentage, 100)}%` }}></span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Right: grade + action */}
                          {attempt.is_completed ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexShrink: 0 }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{
                                  fontFamily: "'IBM Plex Sans', sans-serif",
                                  fontWeight: 300, fontSize: 40,
                                  letterSpacing: '-0.04em',
                                  color: textColor(gradeColor(attempt.overall_grade)),
                                  lineHeight: 1,
                                  marginBottom: 4,
                                }}>
                                  {attempt.overall_grade}
                                </div>
                                <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: 'var(--ink-4)' }}>
                                  {Math.round(attempt.total_score)}%
                                </div>
                              </div>
                              <div className="hist-actions">
                                <Link href={`/results/${attempt.id}`} style={{ textDecoration: 'none' }}>
                                  <button className="btn btn-primary btn-sm">
                                    {t('hist_view_results')} <Icon.arrow />
                                  </button>
                                </Link>
                                {deleteButton(attempt)}
                              </div>
                            </div>
                          ) : (
                            <div className="hist-actions" style={{ flexShrink: 0 }}>
                              <Link href={`/questionnaire/${attempt.id}`} style={{ textDecoration: 'none' }}>
                                <button className="btn btn-outline btn-sm">
                                  {isInProgress(attempt) ? t('courses_resume') : t('hist_open')} <Icon.arrow />
                                </button>
                              </Link>
                              {deleteButton(attempt)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </main>

      {toDelete && (
        <ConfirmDelete
          title={t('hist_delete_title')}
          item={[surveyLabel(toDelete, lang), toDelete.cycle_name].filter(Boolean).join(' · ')}
          onConfirm={() => deleteAttempt(toDelete)}
          onClose={() => setToDelete(null)}
        >
          <p>{t('hist_delete_text')}</p>
          <p>{toDelete.is_completed && `${t('hist_delete_reports')} `}{t('hist_delete_tasks')}</p>
        </ConfirmDelete>
      )}

      {/* ── New Assessment Modal ─────────────────────────────── */}
      {showNewCycleModal && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowNewCycleModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--paper)', border: '1px solid var(--line)',
              padding: '36px 40px', maxWidth: 440, width: '100%',
              boxShadow: '0 8px 32px rgba(0,0,0,0.14)',
            }}
          >
            <span style={{
              fontFamily: "'IBM Plex Mono', monospace", fontSize: 9,
              letterSpacing: '0.14em', textTransform: 'uppercase',
              color: 'var(--ink-4)', display: 'block', marginBottom: 14,
            }}>
              {lang === 'tr' ? 'Yeni Değerlendirme' : 'New Assessment'}
            </span>
            <h2 style={{ fontSize: 20, fontWeight: 500, letterSpacing: '-0.02em', marginBottom: 8 }}>
              {lang === 'tr' ? 'Bu değerlendirmeye bir ad verin' : 'Give this assessment a name'}
            </h2>
            <p style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 24, lineHeight: 1.6 }}>
              {lang === 'tr'
                ? 'İsteğe bağlı: Dönemi tanımlamak için bir ad girin. Boş bırakırsanız bugünün tarihi kullanılır.'
                : 'Optional: enter a name to identify this cycle. Leave blank to use today\'s date.'}
            </p>
            <input
              type="text"
              autoFocus
              value={newCycleName}
              onChange={(e) => setNewCycleName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const name = newCycleName.trim() ||
                    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                  try { localStorage.setItem('sx_pending_cycle', name); } catch { /* ignore */ }
                  setShowNewCycleModal(false);
                  router.push('/surveys');
                }
                if (e.key === 'Escape') setShowNewCycleModal(false);
              }}
              placeholder={lang === 'tr' ? 'örn. Q1 2026 (isteğe bağlı)' : 'e.g. Q1 2026 (optional)'}
              style={{
                width: '100%', padding: '11px 14px',
                border: '1px solid var(--line)', background: 'var(--cream)',
                fontFamily: "'IBM Plex Sans', sans-serif", fontSize: 13,
                outline: 'none', marginBottom: 20, boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setShowNewCycleModal(false)}
              >
                {lang === 'tr' ? 'İptal' : 'Cancel'}
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const name = newCycleName.trim() ||
                    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                  try { localStorage.setItem('sx_pending_cycle', name); } catch { /* ignore */ }
                  setShowNewCycleModal(false);
                  router.push('/surveys');
                }}
              >
                {lang === 'tr' ? 'Başlat' : 'Start'} →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
