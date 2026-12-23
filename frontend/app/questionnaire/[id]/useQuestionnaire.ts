'use client';
/* CO-2: Custom hook — all state, derived values, and handlers extracted from
   the 1079-line QuestionnairePage component.  The page is now a thin shell
   (~130 lines) that calls this hook and composes the sub-components.        */

import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLang } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { attemptAPI } from '@/lib/api';
import { emitDataChange } from '@/lib/events';
import { hasSession } from '@/lib/token-storage';
import logger from '@/lib/logger';
import { loc, cleanQuestionText } from '@/components/questionnaire/utils';
import {
  acceptedNumber, allowsNotApplicable, griPhaseOf, isExclusiveChoice, isMultiSelect, normaliseNumberInput, numberProblem,
  phaseMatchName, toggleSelection,
} from '@/lib/questionnaire-answers';
import { answerKey, answerKind, answerToSave, isAnswer, isUnsaved, type Entries } from '@/lib/questionnaire-save';
import { aboutFile, fileProblem, uploadProblem } from '@/lib/upload-files';
import { isQuestionVisible, nextVisibleIdx, prevVisibleIdx, type GivenAnswers } from '@/lib/questionnaire-visibility';
import type { Question, GriPhase, PhaseBoundary, ChapterInfo } from '@/components/questionnaire/types';

/** Everything entered so far, in the form the visibility rule reads. */
function givenAnswers(
  choices: Record<number, number[]>,
  numerical: Record<number, string>,
  na: Record<number, boolean>,
): GivenAnswers {
  const numbers: GivenAnswers['numbers'] = {};
  for (const [qid, raw] of Object.entries(numerical)) {
    const value = normaliseNumberInput(raw);
    numbers[Number(qid)] = value === null ? null : Number(value);
  }
  return { choices, numbers, na };
}

// ────────────────────────────────────────────────────────────────────────────

export function useQuestionnaire() {
  const { id }   = useParams<{ id: string }>();
  const router   = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { lang, t } = useLang();

  const fileInputRef  = useRef<HTMLInputElement>(null);
  const langRef       = useRef(lang);
  const submitLockRef = useRef(false);
  /* surveyId stored so refreshTexts can re-fetch without re-loading the attempt */
  const surveyIdRef   = useRef<number | null>(null);
  /* Fix #22: track mount state so refreshTexts never calls setState after unmount */
  const mountedRef    = useRef(true);
  /** Key of the answer the server has for each question (see lib/questionnaire-save). */
  const savedRef      = useRef<Record<number, string>>({});

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { langRef.current = lang; }, [lang]);

  /* ── Data state ── */
  const [questions,   setQuestions]   = useState<Question[]>([]);
  const [surveyName,  setSurveyName]  = useState('');
  const [cycleName,   setCycleName]   = useState('');
  /** Made in the admin: no GRI phases, so no phase grouping, locking or "phase complete" screen. */
  const [isCustom,    setIsCustom]    = useState(false);
  const [currentIdx,  setCurrentIdx]  = useState(0);
  const [loading,     setLoading]     = useState(true);
  const [saving,      setSaving]      = useState(false);
  const [exitSaving,  setExitSaving]  = useState(false);
  const [error,       setError]       = useState('');
  /** Non-empty when Save & Exit failed — shown as a confirmation banner */
  const [exitErr,     setExitErr]     = useState('');
  /** Non-null while the phase-completion interstitial is displayed */
  const [phaseComplete, setPhaseComplete] = useState<number | null>(null);
  /** Briefly true after a successful answer save — shows "✓ Saved" indicator */
  const [savedFlash,  setSavedFlash]  = useState(false);
  const savedFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Answer state — keyed by question.id ── */
  const [answers,      setAnswers]      = useState<Record<number, number[]>>({});
  const [notes,        setNotes]        = useState<Record<number, string>>({});
  const [textAnswers,      setTextAnswers]      = useState<Record<number, string>>({});
  const [numericalAnswers, setNumericalAnswers] = useState<Record<number, string>>({});
  const [pendingFiles, setPendingFiles] = useState<Record<number, File[]>>({});
  /** N/A toggle — keyed by question.id. When true, the question is excluded from scoring. */
  const [naAnswers,    setNaAnswers]    = useState<Record<number, boolean>>({});
  /** Bookmarked/flagged questions — persisted to localStorage, keyed by question.id. */
  const [bookmarks,    setBookmarks]    = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [user, authLoading, router]);

  /* ── Bookmarks: load from localStorage on mount, persist on change ── */
  const BOOKMARK_KEY = `sx_bookmarks_${id}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(BOOKMARK_KEY);
      if (raw) setBookmarks(JSON.parse(raw));
    } catch { /* incognito / quota — ignore */ }
  // Only run once on mount; id is stable for the lifetime of the component
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try { localStorage.setItem(BOOKMARK_KEY, JSON.stringify(bookmarks)); }
    catch { /* ignore */ }
  }, [BOOKMARK_KEY, bookmarks]);

  /**
   * Lightweight re-fetch: only updates question texts + survey name.
   * Does NOT touch answers, notes, currentIdx — so the user keeps their position.
   * Called whenever lang changes after initial load.
   */
  const refreshTexts = useCallback(async () => {
    const sid = surveyIdRef.current;
    if (!sid) return;
    try {
      const { surveyAPI } = await import('@/lib/api');
      // Use the same sector-filtered endpoint so language refresh doesn't
      // accidentally inflate the question list back to 236.
      const [survey, filteredQs] = await Promise.all([
        surveyAPI.getSurvey(sid),
        surveyAPI.getQuestions(sid, Number(id)),
      ]);
      // Fix #22: abort if the component was unmounted while the fetch was in flight
      if (!mountedRef.current) return;
      setSurveyName(survey.name || '');
      const qs = filteredQs as unknown as Question[];   // in the API's order: category by category
      setQuestions(qs);
    } catch { /* non-fatal — keep showing previous texts */ }
  }, [id]); // id is stable for the lifetime of this page

  /* Re-fetch question texts whenever language changes (after initial load) */
  useEffect(() => {
    if (surveyIdRef.current) refreshTexts();
  }, [lang, refreshTexts]);

  const loadData = useCallback(async () => {
    try {
      const attempt = await attemptAPI.getAttempt(Number(id));
      if (attempt.is_completed) { router.replace(`/results/${id}`); return; }

      // Persist the cycle name so the questionnaire header can label this assessment.
      if (attempt.cycle_name) setCycleName(attempt.cycle_name);
      setIsCustom(attempt.is_custom === true);

      const { surveyAPI } = await import('@/lib/api');
      if (!attempt.survey) {
        setError(langRef.current === 'tr' ? 'Ankete bağlı deneme bulunamadı.' : 'Attempt has no associated survey.');
        return;
      }
      /* Save survey ID so refreshTexts can use it on lang switch */
      surveyIdRef.current = attempt.survey;

      // Fetch survey name AND sector-filtered questions in parallel.
      // getQuestions(?attempt=id) returns only universal + the attempt's chosen
      // sector Qs — so 172+8=180 for the combined survey, not all 236.
      const [survey, filteredQs] = await Promise.all([
        surveyAPI.getSurvey(attempt.survey),
        surveyAPI.getQuestions(attempt.survey, Number(id)),
      ]);
      setSurveyName(survey.name || '');

      const qs = filteredQs as unknown as Question[];   // in the API's order: category by category
      setQuestions(qs);

      const preAnswers:   Record<number, number[]> = {};
      const preNotes:     Record<number, string>   = {};
      const preText:      Record<number, string>   = {};
      const preNA:        Record<number, boolean>  = {};
      const preNumerical: Record<number, string>   = {};

      const recorded    = new Set<number>();
      const needsAnswer = new Set(qs.filter((question) => !allowsNotApplicable(question)).map((question) => question.id));

      for (const ans of attempt.answers || []) {
        recorded.add(ans.question);
        if (Array.isArray(ans.choices) && ans.choices.length > 0) preAnswers[ans.question] = ans.choices;
        else if (ans.choice) preAnswers[ans.question] = [ans.choice];
        if (ans.notes)            preNotes[ans.question]     = ans.notes;
        if (ans.text_answer)      preText[ans.question]      = ans.text_answer;
        if (ans.numerical_value != null && ans.numerical_value !== '')
          preNumerical[ans.question] = String(ans.numerical_value);
        // Marked N/A before that was no longer possible here: ask the question again.
        if (ans.not_applicable && !needsAnswer.has(ans.question)) preNA[ans.question] = true;
      }
      const loaded: Entries = { choices: preAnswers, notes: preNotes, texts: preText, numbers: preNumerical, na: preNA };
      savedRef.current = Object.fromEntries(
        qs.filter((question) => recorded.has(question.id)).map((question) => [question.id, answerKey(answerToSave(question, loaded))]),
      );
      setAnswers(preAnswers);
      setNotes(preNotes);
      setTextAnswers(preText);
      setNumericalAnswers(preNumerical);
      setNaAnswers(preNA);

      // Restore bookmarks from server (server is the source of truth).
      // This overwrites the localStorage copy loaded in the bookmark useEffect,
      // which is correct — localStorage is just a fast initial-paint fallback.
      if (Array.isArray(attempt.bookmarked_questions) && attempt.bookmarked_questions.length > 0) {
        const serverBM: Record<number, boolean> = {};
        for (const qid of attempt.bookmarked_questions as number[]) {
          serverBM[Number(qid)] = true;
        }
        setBookmarks(serverBM);
        // Keep localStorage in sync so offline/fast reloads still show flags.
        try {
          localStorage.setItem(`sx_bookmarks_${id}`, JSON.stringify(serverBM));
        } catch { /* ignore quota / incognito */ }
      }

      // Resume from the first unanswered visible question.
      //  • Brand-new attempt (nothing recorded) → first visible question = Q1.
      //  • Resumed attempt (e.g. answered Q1–Q30) → lands on Q31 so the user
      //    continues exactly where they left off, not back at Q1.
      //  • A record with only a note, or with a number that is not possible, leaves its question open.
      // The "X / Y" counter uses visibleIdx (see below), so it always shows the
      // correct visible position regardless of hidden / gate-skipped questions.
      const preGiven = givenAnswers(preAnswers, preNumerical, preNA);
      const firstUnanswered = qs.findIndex(
        (question) =>
          isQuestionVisible(question, preGiven, qs) &&
          !(recorded.has(question.id) && isAnswer(question, answerToSave(question, loaded))),
      );
      setCurrentIdx(firstUnanswered >= 0 ? firstUnanswered : 0);
    } catch (err) {
      logger.error('Failed to load questionnaire:', err);
      setError(langRef.current === 'tr' ? 'Yüklenemedi.' : 'Failed to load.');
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    if (user && id) loadData();
  }, [user, id, loadData]);

  /* ── Derived ── */
  // The dashboard shows the GRI phases only; a custom questionnaire is continued from the Assessment Centre.
  const exitPath    = isCustom ? '/surveys' : '/dashboard';
  const q           = questions[currentIdx];
  const total       = questions.length;          // full list (for index math)
  const given       = useMemo(() => givenAnswers(answers, numericalAnswers, naAnswers), [answers, numericalAnswers, naAnswers]);
  // isLast = true when there are no more visible questions after the current one
  const isLast      = useMemo(() => nextVisibleIdx(currentIdx, questions, given) >= total, [currentIdx, questions, given, total]);
  const selection   = q ? (answers[q.id]      || []) : [];
  const note        = q ? (notes[q.id]        || '') : '';
  const textAns        = q ? (textAnswers[q.id]      || '') : '';
  const numericalValue = q ? (numericalAnswers[q.id] || '') : '';
  const files       = q ? (pendingFiles[q.id] || []) : [];
  /** Whether the current question has been marked Not Applicable */
  const isNA           = q ? (naAnswers[q.id]   ?? false) : false;
  /** Whether the current question is bookmarked for review */
  const isBookmarked   = q ? (bookmarks[q.id]   ?? false) : false;
  const bookmarkedCount = Object.values(bookmarks).filter(Boolean).length;

  // Only count VISIBLE questions (gate-passed + conditional-triggered) in progress
  const visibleQuestions = useMemo(
    () => questions.filter(qq => isQuestionVisible(qq, given, questions)),
    [questions, given],
  );
  // Fix R5-M-01: count questions with a choice, text answer, numerical value, or N/A flag
  const answeredCount = visibleQuestions.filter((qItem) =>
    naAnswers[qItem.id] ||
    (answers[qItem.id] ?? []).length > 0 ||
    (textAnswers[qItem.id] ?? '').trim().length > 0 ||
    acceptedNumber(numericalAnswers[qItem.id], qItem) !== null
  ).length;
  const visibleTotal  = visibleQuestions.length;
  const progress      = visibleTotal > 0 ? Math.round((answeredCount / visibleTotal) * 100) : 0;

  // Visible position of the current question (0-based) — used for the "X / Y" counter.
  // currentIdx is the raw index into the full questions array (including hidden ones);
  // when the first question(s) are hidden (e.g. a GATE with conditional_on_question),
  // the first visible question lands at currentIdx=1 and the counter must show "01", not "02".
  const visibleIdx = useMemo(
    () => (q != null ? visibleQuestions.findIndex(vq => vq.id === q.id) : -1),
    [q, visibleQuestions],
  );

  // isFirst: true when the user is at (or before) the first visible question.
  // Using visibleIdx instead of currentIdx so the Back button is correctly disabled
  // even when hidden questions precede the first visible one.
  const isFirst = visibleIdx <= 0;

  const { isNumerical: isNumericalType, isBinary: isBinaryType, isText: isTextType, hasChoices } = answerKind(q);
  const isMixedType = q?.question_type === 'mixed';
  /** Multi-select when flagged allow_multiple OR typed 'multi' (some rows carry only one). */
  const isMulti     = isMultiSelect(q);
  /** The typed number in API form ("12,5" → "12.5"), or null when it is not a number or not a possible one. */
  const numericalParsed = isNumericalType && q ? acceptedNumber(numericalValue, q) : null;

  const canSubmit =
    isNA ||
    (hasChoices && selection.length > 0) ||
    (isNumericalType && numericalParsed !== null) ||
    (isTextType && textAns.trim().length > 0) ||
    (isMixedType && (selection.length > 0 || textAns.trim().length > 0)) ||
    (!hasChoices && !isTextType && !isNumericalType);

  /** Why "Next" cannot save yet — shown instead of silently ignoring the click. */
  const submitBlockedReason = (): string => {
    const tr = lang === 'tr';
    if (!allowsNotApplicable(q)) {   // a Yes/No gate without the N/A button
      return tr ? 'Lütfen "Evet" veya "Hayır" seçeneğini işaretleyin.' : 'Please select "Yes" or "No".';
    }
    if (isNumericalType) {
      return numericalValue.trim()
        ? normaliseNumberInput(numericalValue) !== null
          ? numberProblem(numericalValue, q ?? {}, lang)
          : (tr ? `"${numericalValue.trim()}" geçerli bir sayı değil. Örnek: 45 veya 12,5. Bilmiyorsanız "Bu soru geçerli değil (N/A)" seçeneğini işaretleyin.`
                : `"${numericalValue.trim()}" is not a valid number. Example: 45 or 12.5. If it does not apply, tick "Not applicable".`)
        : (tr ? 'Lütfen sayısal bir değer girin (örnek: 45 veya 12,5) ya da "Bu soru geçerli değil (N/A)" seçeneğini işaretleyin.'
              : 'Please enter a number (e.g. 45 or 12.5) or tick "Not applicable".');
    }
    if (isTextType) {
      return tr ? 'Lütfen yanıtınızı yazın ya da "Bu soru geçerli değil (N/A)" seçeneğini işaretleyin.'
                : 'Please type your answer or tick "Not applicable".';
    }
    if (isMulti) {
      return tr ? 'Lütfen en az bir seçenek işaretleyin ya da "Bu soru geçerli değil (N/A)" seçeneğini işaretleyin.'
                : 'Please select at least one option or tick "Not applicable".';
    }
    return tr ? 'Lütfen bir seçenek işaretleyin ya da "Bu soru geçerli değil (N/A)" seçeneğini işaretleyin.'
              : 'Please select an option or tick "Not applicable".';
  };

  /* qText / choiceText: use `text` directly — after refreshTexts() the API already
   * returns the correct language in `text`.  loc() is kept as extra safety for
   * cases where text_tr is populated but the API didn't override text.
   * catLabel: always resolved from the stored _tr/_en fields. */
  const qText    = q ? cleanQuestionText(loc(q, lang) || q.text) : '';
  const catLabel = q
    ? (lang === 'tr' && q.category_name_tr) ? q.category_name_tr
      : (lang === 'en' && q.category_name_en) ? q.category_name_en
      : q.category_name
    : '';

  // Fix FH-3: wrap in useMemo so the array is only rebuilt when lang changes,
  // not on every keystroke / state update.  GRI_PHASE_DEFS (module constant)
  // supplies the stable match + num; only the display label depends on lang.
  const GRI_PHASES = useMemo<GriPhase[]>(() => [
    { match: 'Foundation',          num: 1, label: lang === 'tr' ? 'GRI 1 · Temel'             : 'GRI 1 · Foundation'          },
    { match: 'General Disclosures', num: 2, label: lang === 'tr' ? 'GRI 2 · Genel Açıklamalar' : 'GRI 2 · General Disclosures' },
    { match: 'Material Topics',     num: 3, label: lang === 'tr' ? 'GRI 3 · Önemli Konular'    : 'GRI 3 · Material Topics'     },
    { match: 'Sector',              num: 4, label: lang === 'tr' ? 'Sektör Standardı'           : 'Sector Standard'             },
  ], [lang]);

  const currentPhase = q && !isCustom
    ? GRI_PHASES.find(({ match }) => phaseMatchName(q).includes(match)) ?? null
    : null;

  /** Map phase number → { first index, last index, question IDs } — recomputed only when questions list changes */
  const phaseBoundaries = useMemo(() => {
    const map: Record<number, PhaseBoundary> = {};
    questions.forEach((qItem, i) => {
      const num = griPhaseOf(qItem)?.num ?? 1;
      if (!map[num]) map[num] = { start: i, end: i, qIds: [qItem.id] };
      else { map[num].end = i; map[num].qIds.push(qItem.id); }
    });
    return map;
  }, [questions]);

  /** A phase is "complete" when every question in it has at least one choice selected,
   *  text entered, or is marked Not Applicable. */
  const isPhaseComplete = useCallback((phaseNum: number): boolean => {
    const boundary = phaseBoundaries[phaseNum];
    if (!boundary) return true; // phase not present → treat as complete
    return questions.slice(boundary.start, boundary.end + 1).filter((x) => boundary.qIds.includes(x.id)).every((x) =>
      naAnswers[x.id] ||
      (answers[x.id] ?? []).length > 0 ||
      (textAnswers[x.id] ?? '').trim().length > 0 ||
      acceptedNumber(numericalAnswers[x.id], x) !== null
    );
  }, [questions, phaseBoundaries, naAnswers, answers, textAnswers, numericalAnswers]);

  /**
   * The highest GRI phase the user may currently access.
   * Phase 1 is always unlocked; phase N+1 unlocks only when phase N is 100% answered.
   */
  const unlockedUpToPhase = useMemo(() => {
    if (isCustom) return 4;
    for (let p = 1; p <= 4; p++) {
      if (!isPhaseComplete(p)) return p;
    }
    return 4; // all phases answered
  }, [isPhaseComplete, isCustom]);

  /* ── Handlers ── */
  // Fix C-3: use functional updater form throughout so rapid state changes
  // (e.g. fast tapping on mobile, React concurrent mode batching) never read
  // a stale snapshot of the previous state and silently un-select a choice.
  const toggleChoice = (choiceId: number) => {
    if (!q) return;
    const qid = q.id;
    const multi = isMultiSelect(q);
    // "Hiçbiri" / "None" cannot be combined with the other options.
    const exclusiveIds = multi ? q.choices.filter(isExclusiveChoice).map((c) => c.id) : [];
    setAnswers((prev) => ({
      ...prev,
      [qid]: toggleSelection(prev[qid] ?? [], choiceId, multi, exclusiveIds),
    }));
    setError('');
  };

  const addFiles = (newFiles: FileList | null) => {
    if (!newFiles || !q) return;
    const qid = q.id;
    const refused: string[] = [];
    const valid = Array.from(newFiles).filter((f) => {
      const problem = fileProblem(f, lang);
      if (problem) refused.push(aboutFile(f.name, problem));
      return !problem;
    });
    setError(refused.length ? `${lang === 'tr' ? 'Eklenemedi.' : 'Not added.'} ${refused.join(' ')}` : '');
    // Fix C-3: functional updater — prev captures the latest state
    if (valid.length) setPendingFiles((prev) => ({ ...prev, [qid]: [...(prev[qid] ?? []), ...valid] }));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeFile = (idx: number) => {
    if (!q) return;
    const qid = q.id;
    // Fix C-3: functional updater
    setPendingFiles((prev) => ({ ...prev, [qid]: (prev[qid] ?? []).filter((_, i) => i !== idx) }));
  };

  /** Convenience setters exposed to child components */
  const updateTextAnswer = (val: string) => {
    if (!q) return;
    setTextAnswers((prev) => ({ ...prev, [q.id]: val }));
  };

  const updateNumericalAnswer = (val: string) => {
    if (!q) return;
    setNumericalAnswers((prev) => ({ ...prev, [q.id]: val }));
    setError('');
  };

  const updateNote = (val: string) => {
    if (!q) return;
    setNotes((prev) => ({ ...prev, [q.id]: val }));
  };

  /** Bookmark / un-bookmark the current question for later review.
   *  Updates local state immediately, then persists the full flag list to the
   *  server so history / dashboard can show which questions are pending review.
   *  The server call is fire-and-forget; localStorage is the offline fallback. */
  const toggleBookmark = () => {
    if (!q) return;
    const qid = q.id;
    setBookmarks((prev) => {
      const next = { ...prev, [qid]: !prev[qid] };
      // Build the updated list of flagged IDs and push to server
      const flaggedIds = Object.entries(next)
        .filter(([, v]) => v)
        .map(([k]) => Number(k));
      attemptAPI.updateBookmarks(Number(id), flaggedIds).catch(() => {
        // Silent failure — bookmarks already written to localStorage by the
        // persisting useEffect above, so they survive page refreshes.
      });
      return next;
    });
  };

  /** Toggle the Not-Applicable flag for the current question.
   *  When turned ON, clears any selected choices so the UI is consistent. */
  const toggleNA = () => {
    if (!q) return;
    const qid = q.id;
    setNaAnswers((prev) => {
      const next = !prev[qid];
      // Clear choices when switching N/A on so the UI doesn't show a stale selection
      if (next) setAnswers((a) => ({ ...a, [qid]: [] }));
      return { ...prev, [qid]: next };
    });
  };

  const entries = useMemo<Entries>(
    () => ({ choices: answers, notes, texts: textAnswers, numbers: numericalAnswers, na: naAnswers }),
    [answers, notes, textAnswers, numericalAnswers, naAnswers],
  );

  /**
   * FM-1: Shared answer-save helper for every way of leaving a question.
   *
   * @param saveEmpty  When true, also submits a record for "no-choice, non-text"
   *                   questions (Fix C-07) so progress is tracked server-side.
   *                   Only handleNext passes true — the other ways don't need it.
   * @returns The answer ID returned by the API, or null when nothing was sent.
   */
  const saveCurrentAnswer = async (saveEmpty = false): Promise<number | null> => {
    if (!q) return null;
    const entered = answerToSave(q, entries);
    if (!entered && !(saveEmpty && !hasChoices && !isTextType && !isNumericalType)) return null;
    const res = await attemptAPI.submitAnswer(
      Number(id), q.id, entered?.choice ?? null, entered?.choices, entered?.notes ?? '', entered?.text ?? '',
      entered?.notApplicable ?? false, entered?.number,
    );
    savedRef.current[q.id] = answerKey(entered);
    return res?.id ?? null;
  };

  /** Upload the files chosen for the current question. Those that fail stay in the list; their names are returned. */
  /** Uploads the files of this question and returns what went wrong, one text for each file that failed. */
  const uploadFiles = async (answerId: number): Promise<string[]> => {
    if (!q || files.length === 0) return [];
    const qid = q.id;
    // Fix FM-8: in parallel, so 5 files take as long as one. Promise.allSettled never throws.
    const results = await Promise.allSettled(files.map((file) => attemptAPI.uploadDocument(answerId, file)));
    const failed: File[] = [];
    const problems: string[] = [];
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') return;
      failed.push(files[i]);
      problems.push(aboutFile(files[i].name, uploadProblem(result.reason, lang)));
    });
    setPendingFiles((prev) => ({ ...prev, [qid]: failed }));
    return problems;
  };

  /** Flash the "✓ Saved" indicator for 1.8 s */
  const flashSaved = useCallback(() => {
    if (savedFlashTimer.current) clearTimeout(savedFlashTimer.current);
    setSavedFlash(true);
    savedFlashTimer.current = setTimeout(() => setSavedFlash(false), 1800);
  }, []);

  const handleNext = async () => {
    if (!q || saving || submitLockRef.current) return;
    // The Next button stays clickable so an incomplete answer gets an
    // explanation instead of a silently dead button.
    if (!canSubmit) {
      setError(submitBlockedReason());
      return;
    }
    submitLockRef.current = true;
    setSaving(true);
    setError('');
    try {
      // FM-1: single call replaces the 4-branch inline dispatch
      const answerId = await saveCurrentAnswer(true);
      if (answerId !== null) flashSaved();

      const failedUploads = answerId ? await uploadFiles(answerId) : [];
      if (failedUploads.length > 0) {
        setError(lang === 'tr'
          ? `Yüklenemeyen belgeler var. ${failedUploads.join(' ')}`
          : `Some documents failed to upload. ${failedUploads.join(' ')}`);
        // Fix H-06: do NOT complete the attempt when uploads failed on the
        // last question — the user must retry or acknowledge before we mark
        // the assessment complete.
        return;
      }

      if (isLast) {
        await attemptAPI.completeAttempt(Number(id));
        emitDataChange({ source: 'questionnaire', id });
        router.push(`/results/${id}`);
      } else {
        // ── Gate / Conditional aware next-question navigation ──────────
        const nextIdx = nextVisibleIdx(currentIdx, questions, given);

        // If no more visible questions remain, complete the attempt
        if (nextIdx >= questions.length) {
          await attemptAPI.completeAttempt(Number(id));
          emitDataChange({ source: 'questionnaire', id });
          router.push(`/results/${id}`);
          return;
        }

        // Sequential phase gate: show the interstitial when the user just completed
        // an entire phase for the first time (unlockedUpToPhase advances to phaseNum+1).
        const qPhaseNum = griPhaseOf(q)?.num ?? 1;
        const boundary  = phaseBoundaries[qPhaseNum];
        const isLastOfPhase = boundary != null && currentIdx === boundary.end;
        if (
          !isCustom &&
          isLastOfPhase &&
          qPhaseNum < 4 &&
          isPhaseComplete(qPhaseNum) &&
          unlockedUpToPhase === qPhaseNum + 1
        ) {
          setPhaseComplete(qPhaseNum);
        } else {
          setCurrentIdx(nextIdx);
        }
      }
    } catch (err) {
      logger.error('Failed to save answer:', err);
      setError(lang === 'tr' ? 'Kaydedilemedi, tekrar dene.' : 'Could not save — please retry.');
    } finally {
      setSaving(false);
      submitLockRef.current = false;
    }
  };

  /**
   * Save what was entered for the current question before another one is shown.
   * @returns false when the user has to stay here: the save failed, or is still running.
   */
  const saveBeforeLeaving = async (): Promise<boolean> => {
    if (submitLockRef.current) return false;
    if (!q || (!isUnsaved(q, entries, savedRef.current) && files.length === 0)) return true;
    submitLockRef.current = true;
    setSaving(true);
    setError('');
    try {
      const answerId = await saveCurrentAnswer();
      if (answerId === null) return true;   // files without an answer: they wait in the list of this question
      flashSaved();
      const failedUploads = await uploadFiles(answerId);
      if (failedUploads.length === 0) return true;
      // Fix R4-M-04: the user decides whether to go on without the files that failed.
      const proceed = window.confirm(lang === 'tr'
        ? `${failedUploads.length} dosya yüklenemedi.\n${failedUploads.join('\n')}\n\nYine de devam etmek istiyor musunuz? Dosyalar kaydedilmeyecek.`
        : `${failedUploads.length} file(s) failed to upload.\n${failedUploads.join('\n')}\n\nProceed anyway? Those files will not be saved.`);
      if (proceed) setPendingFiles((prev) => ({ ...prev, [q.id]: [] }));
      return proceed;
    } catch (err) {
      logger.error('Failed to save the answer before leaving the question:', err);
      setError(lang === 'tr'
        ? 'Cevabınız kaydedilemedi, bu yüzden bu soruda kaldınız. Lütfen tekrar deneyin.'
        : 'Your answer could not be saved, so you are still on this question. Please try again.');
      return false;
    } finally {
      setSaving(false);
      submitLockRef.current = false;
    }
  };

  const goTo = async (targetIdx: number) => {
    if (!(await saveBeforeLeaving())) return;
    setError('');
    setCurrentIdx(targetIdx);
  };

  const handlePrev = async () => {
    if (!isFirst) await goTo(prevVisibleIdx(currentIdx, questions, given));
  };

  const handleJumpTo = async (targetIdx: number) => {
    if (targetIdx === currentIdx) return;
    // Sequential phase gate — silently block navigation to questions in locked phases
    const targetQItem = questions[targetIdx];
    if (targetQItem) {
      const targetPhaseNum = griPhaseOf(targetQItem)?.num ?? 1;
      if (targetPhaseNum > unlockedUpToPhase) return;
      // Gate / conditional gate — block navigation to questions that are currently hidden
      if (!isQuestionVisible(targetQItem, given, questions)) return;
    }
    await goTo(targetIdx);
  };

  /** Jump to the next bookmarked (flagged) visible question after currentIdx,
   *  wrapping around to the first if there are none after the current position.
   *  Saves the current answer first (same as handleJumpTo). */
  const handleJumpToNextFlagged = async () => {
    // Collect raw question-array indices that are both visible and bookmarked
    const flaggedIdxs: number[] = [];
    for (let i = 0; i < questions.length; i++) {
      const qItem = questions[i];
      if (bookmarks[qItem.id] && isQuestionVisible(qItem, given, questions)) {
        flaggedIdxs.push(i);
      }
    }
    if (flaggedIdxs.length === 0) return;
    // First flagged AFTER currentIdx; wrap to beginning if none found after
    const nextIdx = flaggedIdxs.find(i => i > currentIdx) ?? flaggedIdxs[0];
    await handleJumpTo(nextIdx);
  };

  const handleSaveAndExit = async () => {
    if (exitSaving || submitLockRef.current) return;
    submitLockRef.current = true;
    setExitSaving(true);
    setExitErr('');
    // Fix CRIT-3: whatever could not be saved is named, and the user decides whether to leave.
    let problem = '';
    try {
      const answerId      = await saveCurrentAnswer();
      const failedUploads = answerId === null ? [] : await uploadFiles(answerId);
      // Files of a question without an answer, here or further back, have nothing to be attached to.
      const waiting = Object.entries(pendingFiles).some(([qid, list]) =>
        list.length > 0 && (answerId === null || Number(qid) !== q?.id));
      if (failedUploads.length > 0) {
        problem = lang === 'tr'
          ? `Yüklenemeyen belgeler var. ${failedUploads.join(' ')} Yine de çıkmak istiyor musunuz?`
          : `Some documents failed to upload. ${failedUploads.join(' ')} Exit anyway?`;
      } else if (waiting) {
        problem = lang === 'tr'
          ? 'Eklediğiniz belge, sorusu cevaplanmadan kaydedilemez. Yine de çıkmak istiyor musunuz?'
          : 'A document you added cannot be saved until its question is answered. Exit anyway?';
      }
    } catch (err) {
      logger.error('Save & Exit: answer save failed', err);
      problem = lang === 'tr'
        ? 'Cevap kaydedilemedi. Yine de çıkmak istiyor musunuz?'
        : 'Could not save your answer. Exit anyway?';
    } finally {
      setExitSaving(false);
      submitLockRef.current = false;
    }
    // Only navigate when everything was saved.
    if (problem) setExitErr(problem);
    else router.push(exitPath);
  };

  /* ── Leaving without one of the buttons ── */
  const leavingRef = useRef({ hasUnsaved: (): boolean => false, saveQuietly: () => {} });
  useEffect(() => {
    leavingRef.current = {
      hasUnsaved: () => Object.values(pendingFiles).some((list) => list.length > 0)
        || questions.some((question) => isUnsaved(question, entries, savedRef.current)),
      saveQuietly: () => {
        if (!q || !isUnsaved(q, entries, savedRef.current)) return;
        saveCurrentAnswer()
          .then(() => emitDataChange({ source: 'questionnaire', id }))
          .catch((err) => logger.error('Failed to save the answer after leaving:', err));
      },
    };
  });

  useEffect(() => {
    // Closing or reloading the tab: the browser asks first. Not when the session has just ended,
    // because nothing can be saved any more and the way to the login page must stay open.
    const warn = (event: BeforeUnloadEvent) => {
      if (!hasSession() || !leavingRef.current.hasUnsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      // The browser's Back button only swaps the page, so there is still time to save.
      if (hasSession()) leavingRef.current.saveQuietly();
    };
  }, []);

  /** Read-only chapter overview for the navigation rail: visible questions grouped by
   *  category (in questionnaire order) with answered counts. Pure derivation — it does
   *  not alter answers, visibility rules, scoring or navigation. */
  const chapters = useMemo<ChapterInfo[]>(() => {
    const out: ChapterInfo[] = [];
    const byName = new Map<string, ChapterInfo>();
    questions.forEach((qItem, i) => {
      if (!isQuestionVisible(qItem, given, questions)) return;
      const key = qItem.category_name;
      let ch = byName.get(key);
      if (!ch) {
        const phase = isCustom ? undefined : griPhaseOf(qItem);
        ch = {
          key,
          label: (lang === 'tr' ? qItem.category_name_tr : qItem.category_name_en) || key,
          phaseNum: phase?.num ?? 0,   // 0 = not part of a GRI phase (no phase grouping / locking)
          firstIdx: i, firstOpenIdx: -1, total: 0, answered: 0, idxs: [],
        };
        byName.set(key, ch);
        out.push(ch);
      }
      const done = !!naAnswers[qItem.id] ||
        (answers[qItem.id] ?? []).length > 0 ||
        (textAnswers[qItem.id] ?? '').trim().length > 0 ||
        acceptedNumber(numericalAnswers[qItem.id], qItem) !== null;
      ch.total += 1;
      ch.idxs.push(i);
      if (done) ch.answered += 1;
      else if (ch.firstOpenIdx < 0) ch.firstOpenIdx = i;
    });
    return out;
  }, [questions, given, answers, textAnswers, numericalAnswers, naAnswers, lang, isCustom]);

  /** Leave the questionnaire (used by the "Exit Anyway" button in the error banner) */
  const leave = () => router.push(exitPath);

  return {
    /* routing */
    id,
    /* auth + i18n */
    authLoading,
    lang,
    t,
    /* data */
    questions,
    surveyName,
    cycleName,
    currentIdx,
    visibleIdx,
    loading,
    saving,
    savedFlash,
    exitSaving,
    error,
    exitErr,
    phaseComplete,
    /* answer maps */
    answers,
    textAnswers,
    numericalAnswers,
    /* refs */
    fileInputRef,
    /* derived — current question */
    q,
    total: visibleTotal,    // expose visible count so UI shows correct "X of Y"
    isFirst,
    isLast,
    selection,
    note,
    textAns,
    numericalValue,
    files,
    isNA,
    naAnswers,
    isBookmarked,
    bookmarkedCount,
    bookmarks,
    progress,
    isTextType,
    isMixedType,
    isNumericalType,
    isBinaryType,
    hasChoices,
    isMulti,
    canSubmit,
    qText,
    catLabel,
    /* GRI phase data */
    GRI_PHASES,
    currentPhase,
    phaseBoundaries,
    unlockedUpToPhase,
    chapters,
    /* handlers */
    toggleChoice,
    toggleNA,
    toggleBookmark,
    addFiles,
    removeFile,
    updateTextAnswer,
    updateNumericalAnswer,
    updateNote,
    handleNext,
    handlePrev,
    handleJumpTo,
    handleJumpToNextFlagged,
    handleSaveAndExit,
    leave,
    /* state setters */
    setPhaseComplete,
    setCurrentIdx,
    setExitErr,
  } as const;
}
