'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import { useLang } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/components/shared';
import DocumentCard from '@/components/DocumentCard';
import { attemptAPI } from '@/lib/api';
import { combinedReportHref, indexStatus, mergeRecommendations, shortList } from '@/lib/combined-report';
import { PHASES, categoryAvailable, phaseOf } from '@/lib/dashboard-data';
import { CORE_INDEX, SECTOR_STANDARDS } from '@/lib/gri-content-index';
import type { IndexRow } from '@/lib/gri-content-index';
import { PHASE_COPY, phaseTitle } from '@/lib/phase-copy';
import { surveyLabel } from '@/lib/survey-names';
import { sanitizeHtml, gradeColor, priorityColor, scoreColor, textColor } from '@/lib/utils';

/* ─── Types ─────────────────────────────────────────────────── */
interface CategoryScore {
  id: number; key: string; name: string;
  score: number; max_score: number; percentage: number;
}
interface Recommendation {
  category: string; priority: string;
  gri_standard?: string; title?: string; description?: string;
  quick_win?: string; timeline_days?: number; effort?: string;
  score_pct?: number; suggestion?: string; text?: string; recommendation?: string;
}
interface AnswerDoc { id: number; title: string; file: string; file_size_display?: string; }
interface AttemptAnswer {
  id: number; question: number; question_text: string;
  choice_text?: string; choices_display?: string;
  notes?: string; documents?: AnswerDoc[];
}
interface Maturity { label: string; narrative: string; }
interface FullAttempt {
  id: number; is_completed: boolean; completed_at: string | null;
  total_score: number; overall_grade: string;
  survey_name: string; survey_name_tr?: string | null; survey_name_en?: string | null;
  user_name: string;
  category_scores: CategoryScore[];
  recommendations: Recommendation[];
  answers: AttemptAnswer[];
  maturity?: Maturity;
  answered_count?: number;
  shown_questions?: number;   // missing from an older backend
  total_questions?: number;
}

/** An assessment cycle that has a result, to choose the report from. */
interface ReportCycle { name: string; phases_completed: number }

/* ─── Colour helpers ─────────────────────────────────────────── */
function scoreLabel(pct: number, lang: string): string {
  if (pct >= 80) return lang === 'tr' ? 'Mükemmel' : 'Excellent';
  if (pct >= 60) return lang === 'tr' ? 'İyi'       : 'Good';
  if (pct >= 40) return lang === 'tr' ? 'Gelişiyor' : 'Developing';
  if (pct >= 20) return lang === 'tr' ? 'Başlangıç' : 'Initial';
  return lang === 'tr' ? 'Kritik' : 'Critical';
}
function maturityLabel(score: number, lang: string): string {
  if (score >= 80) return lang === 'tr' ? 'Lider'     : 'Leader';
  if (score >= 65) return lang === 'tr' ? 'Gelişmiş'  : 'Advanced';
  if (score >= 50) return lang === 'tr' ? 'Yönetilen' : 'Managed';
  if (score >= 35) return lang === 'tr' ? 'Gelişiyor' : 'Developing';
  return lang === 'tr' ? 'Başlangıç' : 'Initial';
}
function maturityNarrative(score: number, lang: string): string {
  if (score >= 80) return lang === 'tr'
    ? 'Kuruluşunuz GRI standartlarına tam uyum sağlamış ve sektörde lider konumdadır. ESG performansı sistematik olarak izlenmekte ve kamuoyuyla paylaşılmaktadır.'
    : 'Your organisation demonstrates full GRI alignment and leads the sector in sustainability maturity. ESG performance is systematically monitored and publicly disclosed.';
  if (score >= 65) return lang === 'tr'
    ? 'GRI uygulaması gelişmiş düzeyde olup çoğu alanda güçlü sistemler mevcuttur. Bazı boşluklar kapatıldığında sektör liderliğine ulaşılabilir.'
    : 'GRI implementation is advanced with strong systems in most areas. Closing remaining gaps will position your organisation as a sector leader.';
  if (score >= 50) return lang === 'tr'
    ? 'Temel GRI çerçevesi uygulanmaktadır ancak tutarlılık ve derinlik artırılmalıdır. Ölçüm ve raporlama sistemlerinin güçlendirilmesi öncelikli odak noktası olmalıdır.'
    : 'Core GRI framework is in place but consistency and depth need strengthening. Prioritise measurement systems and formalising reporting processes.';
  if (score >= 35) return lang === 'tr'
    ? 'GRI uyumuna yönelik ilk adımlar atılmış, ancak sistematik bir yaklaşım henüz geliştirilmemiştir. Politikaların resmileştirilmesi ve hedef belirlenmesi kritik öneme sahiptir.'
    : 'Initial steps toward GRI alignment have been taken but a systematic approach is not yet in place. Formalising policies and setting measurable targets is the critical next step.';
  return lang === 'tr'
    ? 'GRI uyumu için önemli çalışmalar gerekmektedir. Acil öncelikler: temel politikaların yazılı hale getirilmesi, sorumlu kişilerin atanması ve veri toplama altyapısının kurulması.'
    : 'Significant work is required for GRI alignment. Immediate priorities: documenting baseline policies, assigning owners, and establishing data collection infrastructure.';
}

/* ─── Score Ring SVG ─────────────────────────────────────────── */
function ScoreRing({ score, grade, size = 136 }: { score: number; grade: string; size?: number }) {
  const r = 52 * (size / 136);
  const cx = size / 2, cy = size / 2, stroke = 6;
  const circ = 2 * Math.PI * r;
  const dash  = (score / 100) * circ;
  const color = gradeColor(grade);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={`${dash} ${circ - dash}`} strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: 'stroke-dasharray 1.2s ease' }} />
      <text x={cx} y={cy - 4} textAnchor="middle"
        fontFamily="'IBM Plex Sans', sans-serif" fontWeight="300" fontSize="30"
        letterSpacing="-2" fill="var(--ink)">{score}</text>
      <text x={cx} y={cy + 16} textAnchor="middle"
        fontFamily="'IBM Plex Mono', monospace" fontWeight="700" fontSize="14"
        fill={textColor(color)}>{grade}</text>
    </svg>
  );
}

/* ─── Mini gauge bar ─────────────────────────────────────────── */
function MiniGauge({ label, value, color }: { label: string; value: number | null; color: string }) {
  const pct = value === null ? 0 : Math.min(Math.round(value), 100);
  return (
    <div style={{ flex: 1, minWidth: 140 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{label}</span>
        <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 700, fontSize: 13, color: value === null ? 'var(--ink-4)' : textColor(color) }}>{value === null ? '—' : pct}</span>
      </div>
      <div style={{ height: 5, background: 'var(--line)', borderRadius: 3 }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 1.2s ease' }} />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   Combined Report Page
   ═══════════════════════════════════════════════════════════════ */
export default function CombinedReportPage() {
  return <Suspense><CombinedReport /></Suspense>;   // useSearchParams needs it
}

function CombinedReport() {
  const router = useRouter();
  const wantedCycle = useSearchParams().get('cycle');   // null: the cycle with the most recent result
  const { lang } = useLang();
  const { user, isLoading: authLoading } = useAuth();

  const [attempts,       setAttempts]       = useState<FullAttempt[]>([]);   // one per completed phase
  const [combinedScore,  setCombinedScore]  = useState(0);
  const [combinedGrade,  setCombinedGrade]  = useState('');
  const [cycle,          setCycle]          = useState<string | null>(null);   // the cycle of this report; null: older backend
  const [cycles,         setCycles]         = useState<ReportCycle[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [fetchError,     setFetchError]     = useState('');
  const [tab,            setTab]            = useState<'overview' | 'actions' | 'evidence' | 'index'>('overview');
  /** While printing, every tab is rendered so the PDF holds the whole report */
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;   // another cycle or language may be chosen before this one has arrived
    (async () => {
      try {
        // Single API call — backend returns all phases + combined metrics
        const report = await attemptAPI.getCombinedReport(wantedCycle);
        if (!active) return;
        setAttempts((report.phases ?? [])
          .map((p: { attempt: FullAttempt | null }) => p.attempt)
          .filter((a: FullAttempt | null): a is FullAttempt => !!a && phaseOf(a.survey_name) > 0));
        setCombinedScore(report.combined_score ?? 0);
        setCombinedGrade(report.combined_grade ?? '—');
        setCycle(report.cycle ?? null);
        setCycles(report.cycles ?? []);
      } catch (e) {
        if (!active) return;
        console.error('[combined-report] load error', e);
        setFetchError(lang === 'tr' ? 'Rapor yüklenemedi.' : 'Failed to load report.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, lang, wantedCycle]);   // category names come in the UI language

  /* ── Loading ── */
  if (authLoading || loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
        <div style={{ width: 36, height: 36, border: '2px solid var(--line)', borderTop: '2px solid var(--olive-deep)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: 'var(--ink-4)', letterSpacing: '0.12em' }}>
          {lang === 'tr' ? 'GRI raporu hazırlanıyor…' : 'Preparing GRI report…'}
        </span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const phaseTotal      = PHASES.length;
  const attemptOf       = (num: number) => attempts.find((a) => phaseOf(a.survey_name) === num) ?? null;
  const phasesCompleted = attempts.length;

  /* ── Fetch error ── */
  if (fetchError) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)' }}>
        <div className="no-print"><AppNav /></div>
        <main className="wrap" style={{ padding: '64px 32px', textAlign: 'center' }}>
          <p style={{ fontSize: 13, color: 'var(--danger)' }}>{fetchError}</p>
          <Link href="/history" style={{ textDecoration: 'none' }}>
            <button className="btn btn-outline" style={{ marginTop: 16 }}>← {lang === 'tr' ? 'Geri' : 'Back'}</button>
          </Link>
        </main>
      </div>
    );
  }

  /* ── Empty state ── */
  if (phasesCompleted === 0) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cream)' }}>
        <div className="no-print"><AppNav /></div>
        <main className="wrap" style={{ padding: '80px 32px', textAlign: 'center', maxWidth: 600 }}>
          <p style={{ fontSize: 36, fontWeight: 300, letterSpacing: '-0.03em', marginBottom: 12 }}>0</p>
          <h2 style={{ fontSize: 20, fontWeight: 400, marginBottom: 10 }}>
            {lang === 'tr' ? 'Tamamlanmış değerlendirme bulunamadı' : 'No completed assessments found'}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 32, lineHeight: 1.6 }}>
            {lang === 'tr'
              ? 'Birleştirilmiş GRI raporu için en az bir aşama (Yönetişim, Çevre, Sosyal, Ekonomik veya Sektör) tamamlanmalıdır.'
              : 'Complete at least one phase (Governance, Environment, Social, Economic or Sector) to generate your consolidated report.'}
          </p>
          <Link href="/surveys" style={{ textDecoration: 'none' }}>
            <button className="btn btn-primary">
              {lang === 'tr' ? 'Değerlendirmeye Başla' : 'Start GRI Assessment'} <Icon.arrow />
            </button>
          </Link>
        </main>
      </div>
    );
  }

  const cycleName = (c: string) => c || (lang === 'tr' ? 'Adsız dönem' : 'Unnamed cycle');

  const companyName = (user as { company_name?: string; username?: string })?.company_name || user?.username || '';
  const reportDate  = new Date().toLocaleDateString(
    lang === 'tr' ? 'tr-TR' : 'en-GB',
    { day: 'numeric', month: 'long', year: 'numeric' }
  );

  /* E/S/G pillars: the scores of the Environment, Social and Governance phases (as on the dashboard) */
  const pillarKeys = ['environmental', 'social', 'governance'] as const;
  const pillarScore = (k: typeof pillarKeys[number]) =>
    attemptOf(PHASES.find((p) => p.pillar === k)!.num)?.total_score ?? null;

  /* Render every tab, print, then go back to the open tab */
  const savePdf = () => {
    setIsPrinting(true);
    window.addEventListener('afterprint', () => setIsPrinting(false), { once: true });
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  /* Short phase name for tags: "Environment"; the sector phase shows which sector */
  const phaseTag = (a: FullAttempt) => {
    const phase = PHASES.find((p) => p.num === phaseOf(a.survey_name));
    if (phase?.num === phaseTotal) return surveyLabel(a, lang).replace(/^[^:]*:\s*/, '');
    return (lang === 'tr' ? phase?.tr : phase?.en) ?? '';
  };

  /* All categories sorted worst → best; those that do not apply come last */
  type CatWithPhase = CategoryScore & { phase: string };
  const allCategories: CatWithPhase[] = attempts
    .flatMap((p) => (p.category_scores ?? []).map((c) => ({ ...c, phase: phaseTag(p) })))
    .sort((a, b) => Number(categoryAvailable(b)) - Number(categoryAvailable(a)) || a.percentage - b.percentage);

  /* All recommendations, one card per action, High → Medium → Low */
  type RecWithPhase = Recommendation & { phase: string };
  const allRecs = mergeRecommendations<RecWithPhase>(
    attempts.flatMap((p) => (p.recommendations ?? []).map((r) => ({ ...r, phase: phaseTag(p) }))));
  const highRecs   = allRecs.filter((r) => r.priority?.toLowerCase() === 'high');
  const mediumRecs = allRecs.filter((r) => r.priority?.toLowerCase() === 'medium');
  const lowRecs    = allRecs.filter((r) => r.priority?.toLowerCase() === 'low');

  /* All evidence (notes / documents) */
  type AnsWithPhase = AttemptAnswer & { phase: string };
  const allEvidence: AnsWithPhase[] = attempts
    .flatMap((p) => (p.answers ?? [])
      .filter((a) => a.notes || (a.documents?.length ?? 0) > 0)
      .map((a) => ({ ...a, phase: phaseTag(p) }))
    );

  const totalQsAnswered = attempts.reduce((s, p) => s + (p.answered_count ?? 0), 0);
  const totalQs         = attempts.reduce((s, p) => s + (p.shown_questions ?? p.total_questions ?? 0), 0);

  /* Pillar label/color helpers */
  const pillarLabel = (k: string) => ({
    environmental: { en: 'Environmental', tr: 'Çevre' },
    social:        { en: 'Social',        tr: 'Sosyal' },
    governance:    { en: 'Governance',    tr: 'Yönetişim' },
  }[k]?.[lang as 'en' | 'tr'] ?? k);

  const pillarColor = (k: string) => {
    if (k === 'environmental') return 'var(--olive-deep)';
    if (k === 'social')        return 'var(--olive)';
    return 'var(--ink-2)';
  };

  return (
    <div style={{ background: 'var(--cream)', minHeight: '100vh' }}>
      <div className="no-print"><AppNav /></div>

      <main className="wrap" style={{ padding: '32px 32px 100px', maxWidth: 980 }}>

        {/* ── Toolbar ── */}
        <div className="no-print" style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32,
        }}>
          <Link href="/history" style={{ textDecoration: 'none', fontSize: 11, color: 'var(--ink-3)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            ← {lang === 'tr' ? 'Geçmişe Dön' : 'Back to History'}
          </Link>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/surveys" style={{ textDecoration: 'none' }}>
              <button className="btn btn-outline btn-sm">
                {lang === 'tr' ? 'Değerlendirmeler' : 'Assessments'} <Icon.plus />
              </button>
            </Link>
            {/* Email share button */}
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                const of = cycle ? ` (${cycle})` : '';
                const subject = encodeURIComponent(
                  lang === 'tr'
                    ? `Birleşik GRI Raporu${of} — ${combinedScore}%`
                    : `Combined GRI Report${of} — ${combinedScore}%`
                );
                const url  = window.location.origin + (cycle === null ? '/results/combined' : combinedReportHref(cycle));
                const period = cycle ? `${lang === 'tr' ? 'Dönem' : 'Cycle'}: ${cycle}\n` : '';
                const body = encodeURIComponent(
                  lang === 'tr'
                    ? `Merhaba,\n\nBirleşik GRI sürdürülebilirlik raporumu paylaşmak istedim.\n\n${period}Genel Puan: ${combinedScore}%  |  Not: ${combinedGrade}\n\nRapor: ${url}`
                    : `Hello,\n\nI wanted to share my Combined GRI Sustainability Report.\n\n${period}Overall Score: ${combinedScore}%  |  Grade: ${combinedGrade}\n\nReport: ${url}`
                );
                window.location.href = `mailto:?subject=${subject}&body=${body}`;
              }}
            >
              ✉ {lang === 'tr' ? 'E-posta ile Paylaş' : 'Share via Email'}
            </button>
            <button className="btn btn-primary btn-sm" onClick={savePdf}>
              <Icon.download /> {lang === 'tr' ? 'PDF Kaydet' : 'Save as PDF'}
            </button>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════
            REPORT HEADER
            ══════════════════════════════════════════════════════ */}
        <div className="print-section" style={{
          borderTop: '4px solid var(--ink)', paddingTop: 28, paddingBottom: 28,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 32, flexWrap: 'wrap' }}>

            {/* Left: metadata */}
            <div style={{ flex: 1, minWidth: 280 }}>
              <span style={{
                fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, color: 'var(--ink-4)',
                letterSpacing: '0.14em', textTransform: 'uppercase', display: 'block', marginBottom: 16,
              }}>
                {lang === 'tr' ? 'BİRLEŞTİRİLMİŞ GRI DEĞERLENDİRME RAPORU' : 'CONSOLIDATED GRI COMPETENCY REPORT'}
                {' · '}{reportDate}{' · '}SustIndex
              </span>

              <h1 style={{ fontSize: 26, fontWeight: 400, letterSpacing: '-0.025em', lineHeight: 1.15, marginBottom: 12 }}>
                {lang === 'tr' ? 'GRI Yetkinlik & ESG Performans Raporu' : 'GRI Competency & ESG Performance Report'}
                {companyName && (
                  <>
                    <br />
                    <em style={{ fontStyle: 'italic', color: 'var(--olive-deep)', fontWeight: 500, fontSize: 20 }}>
                      {companyName}
                    </em>
                  </>
                )}
              </h1>

              {cycle !== null && (
                <div className="rp-cycle">
                  <strong id="rp-cycle-label">{lang === 'tr' ? 'Değerlendirme dönemi:' : 'Assessment cycle:'}</strong>
                  {cycles.length > 1 && (
                    <select className="no-print" value={cycle} aria-labelledby="rp-cycle-label"
                      onChange={(e) => { setLoading(true); router.replace(combinedReportHref(e.target.value), { scroll: false }); }}>
                      {cycles.map((c) => (
                        <option key={c.name} value={c.name}>{cycleName(c.name)} · {c.phases_completed}/{phaseTotal}</option>
                      ))}
                    </select>
                  )}
                  <span className={cycles.length > 1 ? 'print-only' : undefined}>{cycleName(cycle)}</span>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginBottom: 12 }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                  <strong style={{ color: 'var(--ink)' }}>{lang === 'tr' ? 'Çerçeve:' : 'Framework:'}</strong>
                  {' '}GRI Universal Standards · TCFD
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                  <strong style={{ color: 'var(--ink)' }}>{lang === 'tr' ? 'Tamamlanan Aşama:' : 'Phases:'}</strong>
                  {' '}{phasesCompleted}/{phaseTotal}
                </span>
                {totalQs > 0 && (
                  <span style={{ fontSize: 11, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
                    {totalQsAnswered}/{totalQs} {lang === 'tr' ? 'soru yanıtlandı' : 'questions answered'}{' · '}
                    {Math.round((totalQsAnswered / totalQs) * 100)}%
                  </span>
                )}
              </div>

              {/* Maturity badge */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                <span style={{
                  background: textColor(scoreColor(combinedScore)), color: '#fff',
                  fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, fontWeight: 700,
                  letterSpacing: '0.1em', textTransform: 'uppercase', padding: '4px 12px',
                }}>
                  {maturityLabel(combinedScore, lang)}
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
                  {lang === 'tr' ? 'GRI Olgunluk Seviyesi' : 'GRI Maturity Level'}
                </span>
              </div>
            </div>

            {/* Right: score ring */}
            <div style={{ textAlign: 'center', flexShrink: 0 }}>
              <ScoreRing score={combinedScore} grade={combinedGrade} size={148} />
              <span style={{
                fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)',
                letterSpacing: '0.1em', display: 'block', marginTop: 6, textTransform: 'uppercase',
              }}>
                {lang === 'tr' ? 'Birleşik Skor' : 'Combined Score'}
              </span>
            </div>
          </div>

          {/* Maturity narrative */}
          <div style={{
            marginTop: 20, padding: '16px 22px',
            background: 'var(--paper)', borderLeft: '3px solid var(--olive-deep)',
            fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.7,
          }}>
            {maturityNarrative(combinedScore, lang)}
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════
            GRI PHASE SCORECARD
            ══════════════════════════════════════════════════════ */}
        <div className="print-section" style={{ marginTop: 20, background: 'var(--paper)', border: '1px solid var(--line)' }}>
          <div style={{
            padding: '12px 24px', borderBottom: '1px solid var(--line)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, color: 'var(--ink-4)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              {lang === 'tr' ? 'GRI Aşama Kart Skoru' : 'GRI Phase Scorecard'}
            </span>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)' }}>
              {phasesCompleted}/{phaseTotal} {lang === 'tr' ? 'tamamlandı' : 'complete'}
            </span>
          </div>

          {PHASES.map(({ num }, i) => {
            const attempt = attemptOf(num);
            const score   = attempt ? Math.round(attempt.total_score ?? 0) : null;
            const grade   = attempt?.overall_grade ?? null;
            const color   = score != null ? scoreColor(score) : 'var(--ink-4)';
            const completedDate = attempt?.completed_at
              ? new Date(attempt.completed_at).toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
              : null;

            return (
              <div key={num} className="rp-row rp-phase" style={{
                borderBottom: i < phaseTotal - 1 ? '1px solid var(--line)' : 'none',
              }}>
                {/* Phase number circle */}
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: attempt ? 'var(--olive-deep)' : 'var(--line)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <span style={{
                    fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 700,
                    color: attempt ? '#fff' : 'var(--ink-3)',
                  }}>
                    {num}
                  </span>
                </div>

                {/* Name + description + bar */}
                <div>
                  <div style={{ fontWeight: attempt ? 600 : 400, fontSize: 13, color: attempt ? 'var(--ink)' : 'var(--ink-4)', marginBottom: 2 }}>
                    {phaseTitle(num, lang)}{num === phaseTotal && attempt ? ` · ${phaseTag(attempt)}` : ''}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--ink-4)', marginBottom: attempt ? 8 : 0 }}>
                    {lang === 'tr' ? PHASE_COPY[num].descTr : PHASE_COPY[num].descEn}
                  </div>
                  {attempt && (
                    <div style={{ height: 3, background: 'var(--line)', borderRadius: 2, maxWidth: 320 }}>
                      <div style={{
                        width: `${Math.min(score ?? 0, 100)}%`, height: '100%',
                        background: color, borderRadius: 2, transition: 'width 1.2s ease',
                      }} />
                    </div>
                  )}
                </div>

                {/* Q count + date */}
                <div style={{ textAlign: 'right' }}>
                  {attempt ? (
                    <>
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: 'var(--ink-3)' }}>
                        {attempt.answered_count ?? '?'}/{attempt.shown_questions ?? attempt.total_questions ?? '?'} {lang === 'tr' ? 'soru' : 'qs'}
                      </div>
                      {completedDate && (
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', marginTop: 2 }}>
                          {completedDate}
                        </div>
                      )}
                    </>
                  ) : (
                    <span style={{ fontSize: 10, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>—</span>
                  )}
                </div>

                {/* Grade */}
                <div style={{ textAlign: 'center' }}>
                  <span style={{
                    fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300, fontSize: 28,
                    color: grade ? textColor(gradeColor(grade)) : 'var(--ink-4)',
                    letterSpacing: '-0.02em', lineHeight: 1,
                  }}>
                    {grade ?? '—'}
                  </span>
                </div>

                {/* Score + link */}
                <div style={{ textAlign: 'right' }}>
                  {score != null ? (
                    <div>
                      <span style={{
                        fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 700, fontSize: 18,
                        color: textColor(color), letterSpacing: '-0.02em',
                      }}>
                        {score}%
                      </span>
                      <br />
                      <Link href={`/results/${attempt!.id}`} className="no-print" style={{ textDecoration: 'none' }}>
                        <span style={{
                          fontSize: 9.5, color: 'var(--olive-deep)',
                          fontFamily: "'IBM Plex Mono', monospace",
                          letterSpacing: '0.04em', cursor: 'pointer',
                        }}>
                          {lang === 'tr' ? 'detay →' : 'detail →'}
                        </span>
                      </Link>
                    </div>
                  ) : (
                    <span style={{
                      fontSize: 10, color: 'var(--ink-4)',
                      fontFamily: "'IBM Plex Mono', monospace",
                      border: '1px solid var(--line)', padding: '2px 8px',
                    }}>
                      {lang === 'tr' ? 'Bekliyor' : 'Pending'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* ══════════════════════════════════════════════════════
            COMBINED ESG PILLAR SCORES
            ══════════════════════════════════════════════════════ */}
        <div className="print-section" style={{
          marginTop: 16, padding: '20px 24px',
          background: 'var(--paper)', border: '1px solid var(--line)',
        }}>
          <span style={{
            fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, color: 'var(--ink-4)',
            letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 18,
          }}>
            {lang === 'tr' ? 'Birleşik ESG Boyut Puanları' : 'Combined ESG Pillar Scores'}
            <span style={{ marginLeft: 10, fontWeight: 400, color: 'var(--ink-4)', fontSize: 8.5 }}>
              {lang === 'tr' ? '(Çevre, Sosyal ve Yönetişim aşamalarının puanları)' : '(scores of the Environment, Social and Governance phases)'}
            </span>
          </span>
          <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            {pillarKeys.map((key) => (
              <MiniGauge key={key} label={pillarLabel(key)} value={pillarScore(key)} color={pillarColor(key)} />
            ))}
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════
            TABS
            ══════════════════════════════════════════════════════ */}
        <div role="tablist" aria-label={lang === 'tr' ? 'Rapor sekmeleri' : 'Report tabs'}
          className="no-print rp-tabs" style={{
            display: 'flex', gap: 0, marginTop: 30, borderBottom: '1px solid var(--line)',
          }}>
          {([
            ['overview', lang === 'tr' ? `Performans Analizi (${allCategories.length})` : `Performance Analysis (${allCategories.length})`],
            ['actions',  lang === 'tr' ? `Aksiyon Planı (${allRecs.length})` : `Action Plan (${allRecs.length})`],
            ['evidence', lang === 'tr' ? `Kanıt Kaydı (${allEvidence.length})` : `Evidence Register (${allEvidence.length})`],
            ['index',    lang === 'tr' ? 'GRI Açıklama Endeksi' : 'GRI Content Index'],
          ] as [typeof tab, string][]).map(([key, label]) => (
            <button key={key} id={`tab-${key}`} role="tab"
              aria-selected={tab === key} aria-controls={`tabpanel-${key}`}
              onClick={() => setTab(key)}
              style={{
                padding: '12px 22px', background: 'none', border: 'none', cursor: 'pointer',
                borderBottom: tab === key ? '2px solid var(--ink)' : '2px solid transparent',
                fontFamily: "'IBM Plex Sans', sans-serif",
                fontWeight: tab === key ? 600 : 400,
                fontSize: 12, color: tab === key ? 'var(--ink)' : 'var(--ink-3)',
                marginBottom: -1, transition: 'color 0.15s', letterSpacing: '0.02em',
              }}>
              {label}
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════
            TAB: PERFORMANCE ANALYSIS
            ══════════════════════════════════════════════════════ */}
        {(tab === 'overview' || isPrinting) && (
          <div role="tabpanel" id="tabpanel-overview" aria-labelledby="tab-overview"
            style={{ marginTop: 24 }}>

            <div className="print-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em' }}>
                {lang === 'tr' ? 'Tüm Aşamalarda Kategori Performansı' : 'Category Performance — All Phases'}
              </h2>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: 'var(--ink-4)' }}>
                {allCategories.length} {lang === 'tr' ? 'kategori · en düşük → en yüksek' : 'categories · lowest → highest'}
              </span>
            </div>

            <div style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}>
              {allCategories.map((cat, i) => {
                const scored = categoryAvailable(cat);
                const pct   = scored ? Math.round(cat.percentage) : 0;
                const color = scored ? scoreColor(pct) : 'var(--ink-4)';
                const label = scored ? scoreLabel(pct, lang) : 'N/A';
                return (
                  <div key={`${cat.id}-${i}`} className="rp-row rp-cat-all" style={{
                    borderBottom: i < allCategories.length - 1 ? '1px solid var(--line)' : 'none',
                  }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 7, color: 'var(--ink)' }}>
                        {cat.name}
                      </div>
                      <div style={{ height: 4, background: 'var(--line)', borderRadius: 2 }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 2, transition: 'width 1.2s ease' }} />
                      </div>
                    </div>
                    <span style={{
                      fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)',
                      textAlign: 'right', letterSpacing: '0.04em',
                    }}>
                      {cat.phase}
                    </span>
                    <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: 'var(--ink-3)', textAlign: 'right' }}>
                      {scored ? `${cat.score}/${cat.max_score} ${lang === 'tr' ? 'puan' : 'pts'}` : ''}
                    </span>
                    <span style={{
                      fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 700, fontSize: 17,
                      color: textColor(color), textAlign: 'right', letterSpacing: '-0.02em',
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {scored ? `${pct}%` : '—'}
                    </span>
                    <span style={{
                      display: 'inline-block', padding: '3px 8px', textAlign: 'center',
                      fontSize: 9, fontFamily: "'IBM Plex Mono', monospace",
                      fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase',
                      color: textColor(color), border: `1px solid ${color}`, borderRadius: 2,
                    }}>
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Legend */}
            <div style={{ marginTop: 12, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              {[
                ['#c1121f', lang === 'tr' ? '0–19%  Kritik'    : '0–19%  Critical'   ],
                ['#e07b39', lang === 'tr' ? '20–39% Başlangıç' : '20–39% Initial'    ],
                ['#b5835a', lang === 'tr' ? '40–59% Gelişiyor' : '40–59% Developing' ],
                ['#52796f', lang === 'tr' ? '60–79% İyi'       : '60–79% Good'       ],
                ['#2d6a4f', lang === 'tr' ? '80–100% Mükemmel' : '80–100% Excellent' ],
              ].map(([color, lbl]) => (
                <div key={lbl} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: color as string, flexShrink: 0 }} />
                  <span style={{ fontSize: 10, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>{lbl}</span>
                </div>
              ))}
            </div>

            {/* PDF CTA */}
            <div className="no-print" style={{
              marginTop: 28, padding: '20px 24px',
              background: 'var(--paper)', border: '1px solid var(--line)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24,
            }}>
              <div>
                <h3 style={{ fontSize: 13, fontWeight: 500, marginBottom: 3 }}>
                  {lang === 'tr' ? 'Tam raporu PDF olarak kaydet' : 'Export full consolidated report as PDF'}
                </h3>
                <p style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                  {lang === 'tr'
                    ? 'Tüm GRI aşamaları tek dosyada — yönetim kurulu ve yatırımcı sunumuna hazır.'
                    : 'All GRI phases in a single document — board-ready and investor-ready.'}
                </p>
              </div>
              <button className="btn btn-primary btn-sm" onClick={savePdf} style={{ flexShrink: 0 }}>
                <Icon.download /> {lang === 'tr' ? 'PDF Kaydet' : 'Save as PDF'}
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════
            TAB: ACTION PLAN
            ══════════════════════════════════════════════════════ */}
        {(tab === 'actions' || isPrinting) && (
          <div role="tabpanel" id="tabpanel-actions" aria-labelledby="tab-actions"
            className="print-break-before" style={{ marginTop: 24 }}>
            {isPrinting && <div className="print-section-header">{lang === 'tr' ? 'Aksiyon Planı' : 'Action Plan'}</div>}
            {allRecs.length === 0 ? (
              <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: '56px 40px', textAlign: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 8 }}>
                  {lang === 'tr' ? 'Tebrikler — Aksiyon önerisi bulunmuyor!' : 'Excellent — No Action Items Found!'}
                </p>
                <p style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  {lang === 'tr' ? 'Tüm kategorilerde mükemmel performans.' : 'Excellent performance across all categories.'}
                </p>
              </div>
            ) : (
              <>
                {/* Priority summary */}
                <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
                  {[
                    { count: highRecs.length,   label: lang === 'tr' ? 'Yüksek Öncelik' : 'High Priority',   color: '#c1121f' },
                    { count: mediumRecs.length, label: lang === 'tr' ? 'Orta Öncelik'   : 'Medium Priority',  color: '#b5835a' },
                    { count: lowRecs.length,    label: lang === 'tr' ? 'Düşük Öncelik'  : 'Low Priority',     color: '#52796f' },
                    { count: allRecs.length,    label: lang === 'tr' ? 'Toplam Aksiyon' : 'Total Actions',    color: 'var(--ink)' },
                  ].filter(({ count }) => count > 0).map(({ count, label, color }) => (
                    <div key={label} style={{
                      padding: '12px 20px', background: 'var(--paper)',
                      border: `1px solid ${color}`,
                      display: 'flex', gap: 10, alignItems: 'center',
                    }}>
                      <span style={{ fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300, fontSize: 30, color: textColor(color), letterSpacing: '-0.03em' }}>{count}</span>
                      <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>{label}</span>
                    </div>
                  ))}
                </div>

                {/* Rec cards */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {allRecs.map((r, i) => {
                    const pColor = priorityColor(r.priority);
                    const title  = r.title || r.text || r.recommendation || r.category;
                    const desc   = r.description || r.suggestion;
                    return (
                      <div key={i} className="print-section" style={{
                        background: 'var(--paper)', border: '1px solid var(--line)',
                        borderLeft: `4px solid ${pColor}`, padding: '18px 22px',
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{
                              fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, fontWeight: 700,
                              color: textColor(pColor), letterSpacing: '0.1em', textTransform: 'uppercase',
                              border: `1px solid ${pColor}`, padding: '2px 7px',
                            }}>
                              {r.priority === 'High'   ? (lang === 'tr' ? 'Yüksek' : 'High')   :
                               r.priority === 'Medium' ? (lang === 'tr' ? 'Orta'   : 'Medium') :
                                                         (lang === 'tr' ? 'Düşük'  : 'Low')}
                            </span>
                            <span style={{ fontSize: 10, color: 'var(--ink-3)', fontFamily: "'IBM Plex Mono', monospace" }}>
                              {shortList(r.categories)}
                            </span>
                            {r.gri_standard && (
                              <span style={{
                                fontSize: 9.5, color: 'var(--olive-deep)',
                                fontFamily: "'IBM Plex Mono', monospace",
                                background: 'var(--olive-wash)', padding: '2px 7px',
                              }}>
                                {r.gri_standard}
                              </span>
                            )}
                            <span style={{
                              fontSize: 9, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace",
                              background: 'var(--cream-deep)', padding: '2px 6px',
                            }}>
                              {r.phases.join(' · ')}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                            {r.score_pct !== undefined && (
                              <span style={{ fontSize: 9.5, fontFamily: "'IBM Plex Mono', monospace", color: textColor(scoreColor(r.score_pct)) }}>
                                {r.score_pct}% {lang === 'tr' ? 'mevcut' : 'current'}
                              </span>
                            )}
                            {r.effort && (
                              <span style={{
                                fontSize: 9, fontFamily: "'IBM Plex Mono', monospace",
                                textTransform: 'uppercase', letterSpacing: '0.06em',
                                color: r.effort === 'High' ? 'var(--danger)' : r.effort === 'Medium' ? 'var(--amber-text)' : 'var(--olive-deep)',
                                border: `1px solid ${r.effort === 'High' ? 'var(--danger)' : r.effort === 'Medium' ? 'var(--amber)' : 'var(--olive-deep)'}`,
                                padding: '1px 6px',
                              }}>
                                {r.effort === 'High'   ? (lang === 'tr' ? 'Yüksek Efor' : 'High Effort')   :
                                 r.effort === 'Medium' ? (lang === 'tr' ? 'Orta Efor'   : 'Medium Effort') :
                                                         (lang === 'tr' ? 'Düşük Efor'  : 'Low Effort')}
                              </span>
                            )}
                            {r.timeline_days && (
                              <span style={{
                                fontSize: 9, fontFamily: "'IBM Plex Mono', monospace",
                                color: 'var(--ink-4)', background: 'var(--cream-deep)', padding: '2px 7px',
                              }}>
                                {r.timeline_days}{lang === 'tr' ? ' gün' : 'd'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink)', marginBottom: 7, lineHeight: 1.4 }}>
                          {title}
                        </div>
                        {desc && (
                          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.65, marginBottom: r.quick_win ? 10 : 0 }}>
                            {desc}
                          </p>
                        )}
                        {r.quick_win && (
                          <div style={{
                            marginTop: 10, padding: '10px 14px',
                            background: 'var(--olive-wash)', display: 'flex', gap: 10, alignItems: 'flex-start',
                          }}>
                            <span style={{
                              fontFamily: "'IBM Plex Mono', monospace", fontSize: 8.5, color: 'var(--olive-deep)',
                              letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700, flexShrink: 0, paddingTop: 1,
                            }}>
                              {lang === 'tr' ? 'Hızlı Kazanım' : 'Quick Win'}
                            </span>
                            <span style={{ fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.55 }}>{r.quick_win}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Implementation Roadmap */}
                <div className="print-section" style={{ marginTop: 24, padding: '20px 24px', background: 'var(--paper)', border: '1px solid var(--line)' }}>
                  <span style={{
                    fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, color: 'var(--ink-4)',
                    letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 16,
                  }}>
                    {lang === 'tr' ? 'Uygulama Yol Haritası' : 'Implementation Roadmap'}
                  </span>
                  <div className="rp-timeline">
                    {[
                      { days: 90,  label: lang === 'tr' ? '0–90 Gün'   : '0–90 Days',  sub: lang === 'tr' ? 'Hızlı kazanımlar' : 'Quick wins'   },
                      { days: 180, label: lang === 'tr' ? '90–180 Gün' : '90–180 Days', sub: lang === 'tr' ? 'Orta vadeli'      : 'Mid-term'     },
                      { days: 365, label: lang === 'tr' ? '180–365 Gün': '180–365 Days',sub: lang === 'tr' ? 'Uzun vadeli'      : 'Long-term'    },
                    ].map(({ days, label, sub }) => {
                      const lowerBound: Record<number, number> = { 90: 0, 180: 90, 365: 180 };
                      const bucket = allRecs.filter((r) => {
                        const td = r.timeline_days ?? 90;
                        return td <= days && td > (lowerBound[days] ?? 0);
                      });
                      const accent = days === 90 ? '#c1121f' : days === 180 ? 'var(--amber)' : 'var(--olive-deep)';
                      return (
                        <div key={days} style={{ borderTop: `3px solid ${accent}`, paddingTop: 14 }}>
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: 'var(--ink)', marginBottom: 2, fontWeight: 600 }}>
                            {label}
                          </div>
                          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', marginBottom: 10 }}>
                            {bucket.length} {lang === 'tr' ? 'aksiyon' : 'actions'} · {sub}
                          </div>
                          {bucket.slice(0, 5).map((r, j) => (
                            <div key={j} style={{
                              fontSize: 11.5, color: 'var(--ink-2)', marginBottom: 6, lineHeight: 1.4,
                              paddingLeft: 10, borderLeft: `2px solid ${priorityColor(r.priority)}`,
                            }}>
                              {r.title || r.category}
                            </div>
                          ))}
                          {bucket.length > 5 && (
                            <div style={{ fontSize: 10, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace", marginTop: 4 }}>
                              +{bucket.length - 5} {lang === 'tr' ? 'daha' : 'more'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════
            TAB: EVIDENCE REGISTER
            ══════════════════════════════════════════════════════ */}
        {(tab === 'evidence' || isPrinting) && (
          <div role="tabpanel" id="tabpanel-evidence" aria-labelledby="tab-evidence"
            className="print-break-before" style={{ marginTop: 24 }}>
            {isPrinting && <div className="print-section-header">{lang === 'tr' ? 'Kanıt Kaydı' : 'Evidence Register'}</div>}
            {allEvidence.length === 0 ? (
              <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: '56px 40px', textAlign: 'center' }}>
                <p style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 8 }}>
                  {lang === 'tr' ? 'Hiçbir aşamada not veya belge eklenmemiş.' : 'No notes or documents added across any phase.'}
                </p>
                <p style={{ fontSize: 11, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
                  {lang === 'tr' ? 'Değerlendirme sırasında soru başına not ve kanıt dosyası ekleyebilirsiniz.' : 'Add per-question notes and evidence files during the assessment.'}
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {allEvidence.map((ans, i) => (
                  <div key={ans.id} className="print-section" style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: '18px 22px' }}>
                    <div style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'flex-start' }}>
                      <span style={{
                        fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, color: 'var(--ink-4)',
                        letterSpacing: '0.06em', flexShrink: 0, paddingTop: 2,
                      }}>
                        Q{String(i + 1).padStart(2, '0')}
                      </span>
                      <span style={{
                        fontSize: 9, color: 'var(--olive-deep)',
                        fontFamily: "'IBM Plex Mono', monospace",
                        background: 'var(--olive-wash)', padding: '1px 7px', flexShrink: 0,
                      }}>
                        {ans.phase}
                      </span>
                      <div className="prose" style={{ fontSize: 13, color: 'var(--ink-2)', flex: 1, lineHeight: 1.5 }}
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(ans.question_text || '') }} />
                    </div>
                    {ans.choices_display && ans.choices_display !== 'No answer provided' && (
                      <div style={{ marginBottom: 10, paddingLeft: 26 }}>
                        <span style={{ background: 'var(--olive-wash)', padding: '3px 10px', fontSize: 12, color: 'var(--olive-deep)', fontWeight: 500 }}>
                          {ans.choices_display}
                        </span>
                      </div>
                    )}
                    {ans.notes && (
                      <div style={{
                        background: 'var(--cream-deep)', padding: '12px 16px',
                        borderLeft: '3px solid var(--olive-deep)', marginBottom: 8, marginLeft: 26,
                      }}>
                        <span style={{
                          fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)',
                          letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 5,
                        }}>
                          {lang === 'tr' ? 'Not' : 'Note'}
                        </span>
                        <p style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>{ans.notes}</p>
                      </div>
                    )}
                    {(ans.documents?.length ?? 0) > 0 && (
                      <div style={{ marginLeft: 26, display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <span style={{
                          fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)',
                          letterSpacing: '0.1em', textTransform: 'uppercase',
                        }}>
                          {lang === 'tr' ? 'Belgeler' : 'Documents'} ({ans.documents!.length})
                        </span>
                        {ans.documents?.map((doc) => <DocumentCard key={doc.id} doc={doc} />)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════
            TAB: GRI CONTENT INDEX
            ══════════════════════════════════════════════════════ */}
        {(tab === 'index' || isPrinting) && (
          <div role="tabpanel" id="tabpanel-index" aria-labelledby="tab-index"
            className="print-break-before" style={{ marginTop: 24 }}>

            <div className="print-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
              <h2 style={{ fontSize: 15, fontWeight: 600 }}>
                {lang === 'tr' ? 'GRI İçerik Endeksi' : 'GRI Content Index'}
              </h2>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: 'var(--ink-4)' }}>
                G1–G16 · E1–E14 · S1–S24 · EC1–EC9 · {lang === 'tr' ? 'Sektör' : 'Sector'}
              </span>
            </div>

            <div style={{ marginBottom: 16, padding: '12px 16px', background: 'var(--paper)', border: '1px solid var(--line)', fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.6 }}>
              {lang === 'tr'
                ? 'Bu tablo, her kriterin hangi GRI açıklamasına karşılık geldiğini gösterir. Tamamlanan aşamalarda değerlendirilen kriterler ✓ ve puanlarıyla işaretlenmiştir.'
                : 'This table maps each criterion to its GRI disclosure. Criteria assessed in completed phases are marked ✓ with their score.'}
            </div>

            {PHASES.map(({ num: phase }) => {
              const attempt = attemptOf(phase);
              // Core phases list every criterion; the sector phase has one row, the module that was completed.
              const sector  = phase === phaseTotal ? attempt?.category_scores?.[0] : undefined;
              const rows: IndexRow[] = CORE_INDEX[phase] ?? (attempt && sector
                ? [{ code: sector.key, gri: SECTOR_STANDARDS[sector.key] ?? '—', en: phaseTag(attempt), tr: phaseTag(attempt) }]
                : [{ code: '', gri: '—', en: 'One of the eight sector modules', tr: 'Sekiz sektör modülünden biri' }]);
              const completed = !!attempt;
              return (
                <div key={`gri-${phase}`} style={{ marginBottom: 16, background: 'var(--paper)', border: '1px solid var(--line)' }}>
                  {/* Section header */}
                  <div className="print-heading" style={{
                    padding: '13px 22px',
                    background: completed ? 'var(--olive-wash)' : 'var(--cream-deep)',
                    borderBottom: '1px solid var(--line)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <div>
                      <span style={{ fontWeight: 700, fontSize: 13.5, color: completed ? 'var(--olive-deep)' : 'var(--ink-4)' }}>
                        {phase}. {phaseTitle(phase, lang)}
                      </span>
                      {attempt && (
                        <span style={{
                          marginLeft: 12, fontFamily: "'IBM Plex Mono', monospace",
                          fontSize: 10, color: textColor(gradeColor(attempt.overall_grade)),
                        }}>
                          {Math.round(attempt.total_score)}% · {attempt.overall_grade}
                        </span>
                      )}
                    </div>
                    <span style={{
                      fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, letterSpacing: '0.1em',
                      textTransform: 'uppercase', padding: '3px 10px',
                      background: completed ? 'var(--olive-deep)' : 'transparent',
                      color: completed ? '#fff' : 'var(--ink-4)',
                      border: completed ? 'none' : '1px solid var(--ink-4)',
                    }}>
                      {completed
                        ? (lang === 'tr' ? '✓ Tamamlandı' : '✓ Completed')
                        : (lang === 'tr' ? 'Bekliyor' : 'Pending')}
                    </span>
                  </div>

                  {/* Disclosure rows */}
                  <table className="rp-index" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--line)' }}>
                        {[
                          lang === 'tr' ? 'Açıklama' : 'Disclosure',
                          lang === 'tr' ? 'Başlık' : 'Title',
                          lang === 'tr' ? 'Durum' : 'Status',
                          lang === 'tr' ? 'Konum' : 'Location',
                        ].map((h) => (
                          <th key={h} style={{
                            padding: '8px 16px', textAlign: 'left',
                            fontFamily: "'IBM Plex Mono', monospace", fontSize: 8.5,
                            color: 'var(--ink-4)', letterSpacing: '0.08em', textTransform: 'uppercase',
                            fontWeight: 600,
                          }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((d, j) => {
                        const status = indexStatus(attempt?.category_scores, d.code);
                        return (
                        <tr key={d.code} style={{
                          borderBottom: j < rows.length - 1 ? '1px solid var(--line)' : 'none',
                        }}>
                          <td style={{ padding: '10px 16px', fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: completed ? 'var(--olive-deep)' : 'var(--ink-4)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {d.gri}
                          </td>
                          <td style={{ padding: '10px 16px', fontSize: 12, color: completed ? 'var(--ink-2)' : 'var(--ink-4)', lineHeight: 1.4 }}>
                            {phase < phaseTotal && <strong style={{ fontWeight: 600 }}>{d.code} · </strong>}
                            {lang === 'tr' ? d.tr : d.en}
                          </td>
                          <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                            <span style={{
                              fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5,
                              color: status.state === 'covered' ? 'var(--olive-deep)' : 'var(--ink-4)',
                              fontWeight: status.state === 'covered' ? 700 : 400,
                            }}>
                              {status.state === 'covered' ? `${lang === 'tr' ? '✓ Değerlendirildi' : '✓ Assessed'} · ${status.pct}%`
                                : status.state === 'unscored' ? (lang === 'tr' ? 'Puanlanmadı' : 'Not scored') : '—'}
                            </span>
                          </td>
                          <td style={{ padding: '10px 16px', fontSize: 10, color: 'var(--ink-4)', fontFamily: "'IBM Plex Mono', monospace" }}>
                            {completed && attempt
                              ? `${lang === 'tr' ? 'Rapor' : 'Report'} REF-${String(attempt.id).padStart(4, '0')}`
                              : '—'}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}

            {/* GRI Statement of Use */}
            <div style={{ marginTop: 20, padding: '18px 22px', background: 'var(--paper)', border: '2px solid var(--olive-deep)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                <div>
                  <div style={{
                    fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--olive-deep)',
                    letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 8, fontWeight: 700,
                  }}>
                    {lang === 'tr' ? 'GRI Kullanım Beyanı' : 'GRI Statement of Use'}
                  </div>
                  <p style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.65, maxWidth: 620 }}>
                    {companyName
                      ? `${companyName} ${lang === 'tr'
                          ? `bu raporu GRI Standartları çerçevesini referans alarak hazırlamıştır. ${phasesCompleted}/${phaseTotal} aşama tamamlanmıştır.`
                          : `has prepared this report with reference to the GRI Standards framework. ${phasesCompleted}/${phaseTotal} phases completed.`}`
                      : lang === 'tr'
                        ? `Bu rapor GRI Standartları çerçevesini referans alarak hazırlanmıştır. ${phasesCompleted}/${phaseTotal} aşama tamamlanmıştır.`
                        : `This report has been prepared with reference to the GRI Standards framework. ${phasesCompleted}/${phaseTotal} phases completed.`}
                  </p>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: 'var(--ink-4)', marginBottom: 4 }}>
                    {lang === 'tr' ? 'Rapor Tarihi' : 'Report Date'}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{reportDate}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Final PDF CTA ── */}
        <div className="no-print" style={{
          marginTop: 40, padding: '24px 28px',
          background: 'var(--ink)', color: 'var(--cream)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24, flexWrap: 'wrap',
        }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 500, marginBottom: 4, color: '#fff' }}>
              {lang === 'tr' ? 'Birleştirilmiş GRI Raporunuzu PDF Olarak Kaydedin' : 'Save Your Consolidated GRI Report as PDF'}
            </h3>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', lineHeight: 1.5 }}>
              {lang === 'tr'
                ? 'Tüm GRI aşamaları, aksiyon planı ve kanıt kaydı tek belgede — yönetim kurulu ve yatırımcı sunumuna hazır.'
                : 'All GRI phases, action plan and evidence register in one document — board-ready and investor-ready.'}
            </p>
          </div>
          <button
            onClick={savePdf}
            style={{
              padding: '12px 28px', background: 'var(--olive-deep)', color: '#fff',
              border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
              fontFamily: "'IBM Plex Sans', sans-serif", letterSpacing: '0.02em', flexShrink: 0,
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            <Icon.download />
            {lang === 'tr' ? 'PDF Olarak Kaydet' : 'Save as PDF'}
          </button>
        </div>

      </main>
    </div>
  );
}
