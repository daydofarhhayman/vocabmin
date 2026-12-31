import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Volume2,
  ArrowLeft,
  CheckCircle2,
  ArrowRight,
  XCircle,
  RotateCcw,
  Sparkles,
  Play,
  Layers,
  Headphones,
  PenTool,
  BookOpen,
  Plus
} from 'lucide-react';
import { Word, AppSettings } from '../types';
import { speakWithSettings } from '../services/tts';
import { calculateNextReview } from '../services/srs';
import { getWordDisplayDef, checkPolysemyAnswerMatch } from '../utils/wordLang';
import { buildStructuredQuizOptions, projectStructuredOptions, StructuredOptionRef } from '../utils/studyOptions';
import { storage, getLocalDateString } from '../services/storage';
import { generateClozeData, isClozeAnswerCorrect } from '../utils/cloze';
import { buildCategoryMetas } from '../utils/categoryHelpers';
import { getDailyPageDecor } from '../utils/dailyTheme';
import { useI18n } from '../i18n';
import {
  Badge,
  EmptyState,
  Switch,
  SegmentedControl,
  WashiTape,
  BrushUnderline,
  BotanicalSprig,
  DailyMarginalia,
  CurvedArrow
} from './ui';
import confetti from 'canvas-confetti';

export interface ActiveStudyQuestion {
  mode: 'choice' | 'cloze' | 'speedQuiz';
  currentIndex: number;
  totalQuestions: number;
  term: string;
  pos: string;
  def: string;
  defEn?: string;
  sentence?: string;
  options?: string[];
  isAnswered: boolean;
  userAnswer?: string | null;
  isCorrect?: boolean;
}

interface StudyHubViewProps {
  words: Word[];
  settings: AppSettings;
  initialMode?: 'choice' | 'cloze';
  initialStudyCategory?: string;
  onClearInitialStudyCategory?: () => void;
  onUpdateSettings?: (settings: Partial<AppSettings>) => void;
  onUpdateWordReview: (wordId: string, updates: Partial<Word>, skipStatsCount?: boolean) => void;
  onBatchUpdateReview?: (updates: { id: string; data: Partial<Word> }[]) => void;
  onFinishReviewSession: (count: number) => void;
  onRecordQuizActivity: (score: number) => void;
  onActiveStudyQuestionChange?: (question: ActiveStudyQuestion | null) => void;
  onBack: () => void;
  onOpenAdd?: () => void;
  onOpenReader?: () => void;
  onNavigateToListCategory?: (category: string) => void;
  onOpenAI?: (prompt?: string) => void;
}

type StudyMode = 'choice' | 'flashcard' | 'cloze' | 'listening';

interface SessionQuestion {
  wordId: string;
  word: Word;
  optionRefs: StructuredOptionRef[];
  correctOptionIndex: number;
  clozeSentence?: string;
  clozeAcceptable?: string[];
}

interface SessionResult {
  wordId: string;
  term: string;
  isCorrect: boolean;
  elapsedSec: number;
  word: Word;
}

const STARRED_SCOPE = '__STARRED__';
const TODAY_SCOPE = '__TODAY__';
const UNCAT_SCOPE = '未分類';

export const StudyHubView: React.FC<StudyHubViewProps> = ({
  words,
  settings,
  initialMode = 'choice',
  initialStudyCategory,
  onClearInitialStudyCategory,
  onUpdateSettings,
  onUpdateWordReview,
  onFinishReviewSession,
  onRecordQuizActivity,
  onActiveStudyQuestionChange,
  onBack,
  onOpenAdd,
  onOpenReader,
  onNavigateToListCategory,
  onOpenAI
}) => {
  const { t, lang } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'study'), []);
  const uid = storage.getCurrentUser()?.uid;
  const autoAdvanceKey = uid ? `vocabmin_auto_advance_${uid}` : 'vocabmin_auto_advance_guest';

  const [phase, setPhase] = useState<'setup' | 'session' | 'summary'>('setup');
  const [mode, setMode] = useState<StudyMode>(initialMode === 'cloze' ? 'cloze' : 'choice');
  const [scope, setScope] = useState<string>(initialStudyCategory || 'all');
  const [selectedLevels, setSelectedLevels] = useState<number[]>([0, 1]);
  const [dueOnly, setDueOnly] = useState(false);
  const [limit, setLimit] = useState<number>(settings.reviewLimit || 30);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => {
    try {
      return localStorage.getItem(autoAdvanceKey) === 'true';
    } catch {
      return false;
    }
  });
  // Active session state (stores language-agnostic optionRefs for live I2 switching!)
  const [questions, setQuestions] = useState<SessionQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [isCorrect, setIsCorrect] = useState(false);
  const [alsoValidDef, setAlsoValidDef] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [flashcardRevealed, setFlashcardRevealed] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [results, setResults] = useState<SessionResult[]>([]);

  const questionStartRef = useRef<number>(Date.now());
  const autoAdvanceTimerRef = useRef<number | null>(null);

  // Sync external initialStudyCategory once
  useEffect(() => {
    if (initialStudyCategory) {
      setScope(initialStudyCategory);
      setPhase('setup');
      onClearInitialStudyCategory?.();
    }
  }, [initialStudyCategory, onClearInitialStudyCategory]);

  // Sync reviewLimit from settings changes
  useEffect(() => {
    if (settings.reviewLimit) setLimit(settings.reviewLimit);
  }, [settings.reviewLimit]);

  // Live timer
  useEffect(() => {
    if (phase !== 'session' || answered) return;
    questionStartRef.current = Date.now();
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - questionStartRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [phase, currentIdx, answered]);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
      onActiveStudyQuestionChange?.(null);
    };
  }, [onActiveStudyQuestionChange]);

  const { metas } = useMemo(
    () => buildCategoryMetas(settings.customCategories ?? [], words),
    [settings.customCategories, words]
  );

  const wordsById = useMemo(() => {
    const map = new Map<string, Word>();
    words.forEach((w) => map.set(w.id, w));
    return map;
  }, [words]);

  // Filter words by scope
  const scopedWords = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todayMs = startOfDay.getTime();
    return words.filter((w) => {
      if (scope === STARRED_SCOPE) return Boolean(w.isStarred);
      if (scope === TODAY_SCOPE) return (w.timestamp || 0) >= todayMs;
      if (scope === UNCAT_SCOPE) return !w.category || w.category === '未分類';
      if (scope !== 'all') return (w.category || '') === scope;
      return true;
    });
  }, [words, scope]);

  // Eligible words + auto-relax when selected scope has 0 words in chosen levels (pure derivation, no setState in useMemo!)
  const { eligibleWords, didAutoRelax } = useMemo(() => {
    const now = Date.now();
    let pool = scopedWords.filter((w) => selectedLevels.includes(Math.min(3, Math.max(0, w.level || 0))));
    if (dueOnly) pool = pool.filter((w) => (w.nextReview || 0) <= now);
    if (pool.length === 0 && scopedWords.length > 0 && !dueOnly) {
      return { eligibleWords: scopedWords, didAutoRelax: true };
    }
    return { eligibleWords: pool, didAutoRelax: false };
  }, [scopedWords, selectedLevels, dueOnly]);

  const currentQ = phase === 'session' ? questions[currentIdx] : undefined;

  // LIVE I2 PROJECTION: recomputes option text whenever settings.lang toggles WITHOUT reshuffling!
  const projectedOptions = useMemo(() => {
    if (!currentQ) return [];
    return projectStructuredOptions(currentQ.optionRefs, wordsById, lang);
  }, [currentQ, wordsById, lang]);

  // Inform FloatingAIAssistant to hide during active quiz/review!
  useEffect(() => {
    if (phase !== 'session' || !currentQ) {
      onActiveStudyQuestionChange?.(null);
      return;
    }
    onActiveStudyQuestionChange?.({
      mode: mode === 'cloze' ? 'cloze' : 'choice',
      currentIndex: currentIdx,
      totalQuestions: questions.length,
      term: currentQ.word.term,
      pos: currentQ.word.pos,
      def: answered ? getWordDisplayDef(currentQ.word, lang) : '',
      defEn: answered ? currentQ.word.defEn : undefined,
      sentence: currentQ.clozeSentence || currentQ.word.ex,
      options: projectedOptions,
      isAnswered: answered,
      userAnswer: selectedOptionIdx !== null ? projectedOptions[selectedOptionIdx] : typedAnswer || null,
      isCorrect: answered ? isCorrect : undefined
    });
  }, [
    phase,
    currentQ,
    mode,
    currentIdx,
    questions.length,
    answered,
    lang,
    projectedOptions,
    selectedOptionIdx,
    typedAnswer,
    isCorrect,
    onActiveStudyQuestionChange
  ]);

  const buildQuestions = (pool: Word[]): SessionQuestion[] => {
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, limit >= 9999 ? pool.length : limit);
    return shuffled.map((w) => {
      const { refs, correctOptionIndex } = buildStructuredQuizOptions(w, words);
      const cloze = generateClozeData(w);
      return {
        wordId: w.id,
        word: w,
        optionRefs: refs,
        correctOptionIndex,
        clozeSentence: cloze?.clozeSentence || w.ex || undefined,
        clozeAcceptable: cloze?.acceptableAnswers?.length ? cloze.acceptableAnswers : [w.term.toLowerCase()]
      };
    });
  };

  const handleStartSession = (overridePool?: Word[]) => {
    const pool = overridePool ?? eligibleWords;
    if (pool.length === 0) return;
    const qs = buildQuestions(pool);
    setQuestions(qs);
    setCurrentIdx(0);
    setAnswered(false);
    setSelectedOptionIdx(null);
    setIsCorrect(false);
    setAlsoValidDef(null);
    setTypedAnswer('');
    setFlashcardRevealed(false);
    setResults([]);
    setPhase('session');
  };

  const handleToggleAutoAdvance = (checked: boolean) => {
    setAutoAdvance(checked);
    try {
      localStorage.setItem(autoAdvanceKey, String(checked));
    } catch {}
  };

  const handleLimitChange = (next: number) => {
    setLimit(next);
    onUpdateSettings?.({ reviewLimit: next });
  };

  const speedTag = (sec: number) => {
    if (sec <= 3) return t('study.speed_fast');
    if (sec <= 7) return t('study.speed_good');
    return t('study.speed_slow');
  };

  const applyAnswer = (ok: boolean, quality: number, extraValid?: string | null) => {
    if (!currentQ || answered) return;
    const sec = Math.max(0.5, (Date.now() - questionStartRef.current) / 1000);
    setAnswered(true);
    setIsCorrect(ok);
    setAlsoValidDef(extraValid || null);

    const srsResult = calculateNextReview(currentQ.word, quality);
    onUpdateWordReview(currentQ.word.id, srsResult);
    setResults((prev) => [
      ...prev,
      { wordId: currentQ.word.id, term: currentQ.word.term, isCorrect: ok, elapsedSec: sec, word: currentQ.word }
    ]);

    if (ok && autoAdvance && currentIdx < questions.length - 1) {
      if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = window.setTimeout(() => handleNext(), 850);
    }
  };

  const handleSelectOption = (idx: number) => {
    if (!currentQ || answered) return;
    setSelectedOptionIdx(idx);
    const chosenText = projectedOptions[idx] || '';
    const directCorrect = idx === currentQ.correctOptionIndex;
    const polyMatch = !directCorrect ? checkPolysemyAnswerMatch(currentQ.word, chosenText, words, lang) : null;
    const ok = directCorrect || Boolean(polyMatch);
    const sec = (Date.now() - questionStartRef.current) / 1000;
    const quality = ok ? (sec <= 4 ? 5 : sec <= 9 ? 4 : 3) : 1;
    applyAnswer(ok, quality, polyMatch ? getWordDisplayDef(polyMatch, lang) : null);
  };

  const handleSubmitSpelling = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentQ || answered || !typedAnswer.trim()) return;
    const ok = isClozeAnswerCorrect(
      typedAnswer.trim(),
      currentQ.clozeAcceptable && currentQ.clozeAcceptable.length > 0
        ? currentQ.clozeAcceptable
        : [currentQ.word.term.toLowerCase()]
    );
    applyAnswer(ok, ok ? 4 : 1);
  };

  const handleNext = () => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (currentIdx + 1 >= questions.length) {
      const score = results.filter((r) => r.isCorrect).length;
      onFinishReviewSession(questions.length);
      onRecordQuizActivity(score);
      setPhase('summary');
      const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!prefersReduced && score / Math.max(1, questions.length) >= 0.8) {
        confetti({ particleCount: 45, spread: 55, origin: { y: 0.7 } });
      }
      return;
    }
    setCurrentIdx((i) => i + 1);
    setAnswered(false);
    setSelectedOptionIdx(null);
    setIsCorrect(false);
    setAlsoValidDef(null);
    setTypedAnswer('');
    setFlashcardRevealed(false);
  };

  const scopeLabel =
    scope === 'all'
      ? t('study.cat_all')
      : scope === STARRED_SCOPE
      ? t('study.cat_starred')
      : scope === TODAY_SCOPE
      ? t('study.cat_today')
      : scope === UNCAT_SCOPE
      ? t('study.cat_uncategorized')
      : scope;

  // ── SETUP VIEW ──
  if (phase === 'setup') {
    if (words.length === 0) {
      return (
        <div className="w-full max-w-2xl mx-auto space-y-6 py-2 sm:py-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label={t('common.back')}
              className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] -ml-2 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="inline-flex items-start gap-1.5 flex-wrap">
                <h1 className="relative inline-block font-serif text-2xl sm:text-3xl font-medium text-ink">
                  <span>{t('study.title')}</span>
                  <BrushUnderline className="absolute left-0 -bottom-1.5 w-full h-3" />
                </h1>
                <BotanicalSprig
                  variant="small"
                  className="w-9 h-7 sm:w-10 sm:h-8 -mt-0.5 shrink-0 opacity-90"
                />
              </div>
              <p className="text-xs text-ink-muted mt-1.5">{t('study.subtitle')}</p>
            </div>
          </div>

          <div className="vm-quote-card relative pt-9 pb-7 px-6 sm:px-8 overflow-visible">
            <WashiTape
              variant={dailyDecor.washiVariant}
              className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 sm:h-6 ${dailyDecor.washiRotateClass} z-10`}
            />
            <BotanicalSprig
              variant="branch"
              className="pointer-events-none select-none absolute right-2 bottom-2 w-12 h-16 sm:w-14 sm:h-20 opacity-45"
            />
            <div className="relative z-[1] flex flex-col items-center text-center space-y-3">
              <DailyMarginalia
                id={dailyDecor.doodleId}
                className="w-16 h-14 sm:w-20 sm:h-16 mx-auto"
              />
              <h2 className="text-sm sm:text-base font-semibold text-ink max-w-md">
                {t('study.empty_library')}
              </h2>
              <div className="inline-flex items-center gap-1.5 text-ink-secondary">
                <span className="font-hand text-lg sm:text-xl leading-snug">
                  {t('study.empty_note')}
                </span>
                <CurvedArrow className="w-6 h-3.5 shrink-0 opacity-75" />
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2 w-full sm:w-auto">
                {onOpenAdd && (
                  <button
                    type="button"
                    onClick={onOpenAdd}
                    className="vm-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 text-sm"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>{t('home.empty_cta')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenReader || onBack}
                  className="vm-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 text-sm"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>{onOpenReader ? t('home.go_reader') : t('common.back')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const modeOptions: { id: StudyMode; label: string; icon: React.ReactNode }[] = [
      { id: 'choice', label: t('study.mode_choice'), icon: <Layers className="w-4 h-4" /> },
      { id: 'flashcard', label: t('study.mode_flashcard'), icon: <BookOpen className="w-4 h-4" /> },
      { id: 'cloze', label: t('study.mode_spelling'), icon: <PenTool className="w-4 h-4" /> },
      { id: 'listening', label: t('study.mode_listening'), icon: <Headphones className="w-4 h-4" /> }
    ];

    return (
      <div className="w-full max-w-2xl mx-auto space-y-6 py-2 sm:py-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('common.back')}
            className="vm-btn-ghost min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] -ml-2 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="inline-flex items-start gap-1.5 flex-wrap">
              <h1 className="relative inline-block font-serif text-2xl sm:text-3xl font-medium text-ink">
                <span>{t('study.title')}</span>
                <BrushUnderline className="absolute left-0 -bottom-1.5 w-full h-3" />
              </h1>
              <BotanicalSprig
                variant="small"
                className="w-9 h-7 sm:w-10 sm:h-8 -mt-0.5 shrink-0 opacity-90"
              />
            </div>
            <p className="text-xs text-ink-muted mt-1.5">{t('study.subtitle')}</p>
          </div>
        </div>

        <div className="vm-journal-card relative pt-8 p-5 sm:p-6 space-y-5 overflow-visible">
          <WashiTape
            variant={dailyDecor.washiVariant}
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 sm:h-6 ${dailyDecor.washiRotateClass} z-10`}
          />
          <div className="flex items-center justify-end gap-1.5 text-ink-muted">
            <span className="font-hand text-base sm:text-lg leading-snug">
              {t('study.setup_note')}
            </span>
            <CurvedArrow className="w-5 h-3 shrink-0 opacity-70" />
          </div>
          {/* Mode selector */}
          <SegmentedControl
            ariaLabel={t('study.title')}
            value={mode}
            layout="grid-2-4"
            size="card"
            variant="accent"
            options={modeOptions.map((m) => ({
              value: m.id,
              label: (
                <>
                  {m.icon}
                  <span>{m.label}</span>
                </>
              )
            }))}
            onChange={(v) => setMode(v as StudyMode)}
          />

          {/* Scope selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-secondary block">
              {t('study.category_label')}
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="vm-input w-full px-3 min-h-[44px] sm:min-h-[38px] text-sm cursor-pointer"
            >
              <option value="all">{t('study.cat_all')} ({words.length})</option>
              <option value={STARRED_SCOPE}>{t('study.cat_starred')}</option>
              <option value={TODAY_SCOPE}>{t('study.cat_today')}</option>
              <option value={UNCAT_SCOPE}>{t('study.cat_uncategorized')}</option>
              {metas.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} ({m.count})
                </option>
              ))}
            </select>
          </div>

          {/* Level chips */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ink-secondary block">{t('study.level_label')}</span>
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2, 3].map((lvl) => {
                const active = selectedLevels.includes(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      setSelectedLevels((prev) =>
                        prev.includes(lvl)
                          ? prev.length > 1 ? prev.filter((x) => x !== lvl) : prev
                          : [...prev, lvl].sort()
                      )
                    }
                    className={`px-3 min-h-[40px] sm:min-h-[32px] rounded-lg text-xs font-medium border transition cursor-pointer ${
                      active
                        ? 'bg-accent-soft border-accent/50 text-accent-text'
                        : 'bg-surface-subtle border-border-subtle text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t(`level.${lvl}` as any)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Options row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-border-subtle">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-secondary">{t('study.limit_label')}</span>
              <select
                value={limit}
                onChange={(e) => handleLimitChange(Number(e.target.value))}
                className="vm-input px-2.5 min-h-[40px] sm:min-h-[34px] text-xs cursor-pointer"
              >
                {[10, 20, 30, 50, 100].map((n) => (
                  <option key={n} value={n}>{t('settings.limit_count', { count: n })}</option>
                ))}
                <option value={9999}>{t('settings.limit_unlimited')}</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-secondary">{t('study.due_only')}</span>
              <Switch checked={dueOnly} ariaLabel={t('study.due_only')} onChange={setDueOnly} />
            </div>

            <div className="flex items-center justify-between gap-2 sm:col-span-2">
              <div>
                <span className="text-xs font-medium text-ink-secondary">{t('study.auto_advance')}</span>
                <span className="text-[11px] text-ink-muted ml-2">({t('study.auto_advance_note')})</span>
              </div>
              <Switch checked={autoAdvance} ariaLabel={t('study.auto_advance')} onChange={handleToggleAutoAdvance} />
            </div>
          </div>

          {didAutoRelax && (
            <div className="p-2.5 rounded-lg bg-accent-soft text-accent-text text-xs">
              {t('study.relaxed_hint')}
            </div>
          )}

          {words.length === 0 ? (
            <EmptyState
              icon={<Layers className="w-5 h-5" />}
              title={t('study.empty_library')}
              action={
                <button type="button" onClick={onBack} className="vm-btn-secondary min-h-[40px] px-4 text-xs">
                  {t('common.back')}
                </button>
              }
            />
          ) : eligibleWords.length === 0 ? (
            <p className="text-xs text-warn bg-warn-soft p-3 rounded-lg">{t('study.empty_filter')}</p>
          ) : (
            <button
              type="button"
              onClick={() => handleStartSession()}
              className="vm-btn-primary w-full min-h-[48px] text-sm"
            >
              <Play className="w-4 h-4" />
              <span>
                {t('study.start_btn', { count: Math.min(eligibleWords.length, limit >= 9999 ? eligibleWords.length : limit) })}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // ── SUMMARY VIEW ──
  if (phase === 'summary') {
    const total = results.length;
    const correctCount = results.filter((r) => r.isCorrect).length;
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const wrongWords = results.filter((r) => !r.isCorrect).map((r) => r.word);

    return (
      <div className="w-full max-w-lg mx-auto py-4 space-y-5">
        <div className="vm-journal-card relative p-6 text-center space-y-5">
          <WashiTape
            variant={dailyDecor.altWashiVariant}
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 h-5 ${dailyDecor.altWashiRotateClass} z-10`}
          />
          <div className="w-12 h-12 rounded-xl bg-success-soft text-success flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-medium text-ink">{t('study.summary_title')}</h2>
            <p className="text-xs text-ink-muted">{scopeLabel}</p>
            <p className="font-hand text-lg text-ink-secondary">{t('nav.keep_going')}</p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle">
              <div className="text-xl font-bold text-ink tabular-nums">{accuracy}%</div>
              <div className="text-xs text-ink-muted mt-0.5">{t('study.summary_accuracy')}</div>
            </div>
            <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle">
              <div className="text-xl font-bold text-ink tabular-nums">{total}</div>
              <div className="text-xs text-ink-muted mt-0.5">{t('study.summary_total')}</div>
            </div>
            <div className="p-3 rounded-xl bg-surface-subtle border border-border-subtle">
              <div className="text-xl font-bold text-danger tabular-nums">{wrongWords.length}</div>
              <div className="text-xs text-ink-muted mt-0.5">{t('study.summary_wrong')}</div>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2">
            {wrongWords.length > 0 && (
              <button
                type="button"
                onClick={() => handleStartSession(wrongWords)}
                className="vm-btn-primary min-h-[48px] sm:min-h-[40px] text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t('study.retry_wrong', { count: wrongWords.length })}</span>
              </button>
            )}
            {onNavigateToListCategory && scope !== 'all' && scope !== TODAY_SCOPE && (
              <button
                type="button"
                onClick={() => onNavigateToListCategory(scope)}
                className="vm-btn-secondary min-h-[44px] sm:min-h-[38px] text-sm"
              >
                {t('study.back_to_cat', { cat: scopeLabel })}
              </button>
            )}
            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="vm-btn-ghost min-h-[44px] sm:min-h-[36px] text-sm"
            >
              {t('study.back_to_setup')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── ACTIVE SESSION VIEW ──
  if (!currentQ) return null;

  const progressPct = Math.round(((currentIdx + (answered ? 1 : 0)) / Math.max(1, questions.length)) * 100);
  const currentDefDisplay = getWordDisplayDef(currentQ.word, lang);

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4 py-2">
      {/* Top Progress Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setPhase('setup')}
          className="vm-btn-ghost min-h-[40px] sm:min-h-[32px] px-2 text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t('study.exit')}</span>
        </button>

        <span className="text-xs font-medium text-ink-muted tabular-nums">
          {t('study.progress', { cur: currentIdx + 1, total: questions.length })}
        </span>

        <div className="flex items-center gap-2">
          {(settings.showTimerInReview ?? true) && (
            <span className="text-xs font-mono tabular-nums text-ink-muted px-2 py-0.5 rounded bg-surface-subtle border border-border-subtle">
              {elapsedSec}s
            </span>
          )}
          {onOpenAI && (
            <button
              type="button"
              onClick={() =>
                onOpenAI(`Explain "${currentQ.word.term}" (${currentQ.word.pos}) and give 2 natural TV-show examples.`)
              }
              aria-label={t('study.ask_ai')}
              className="vm-btn-ghost min-h-[40px] sm:min-h-[30px] px-2 text-xs text-accent-text"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('study.ask_ai')}</span>
            </button>
          )}
        </div>
      </div>

      <div className="h-1.5 rounded-full bg-surface-active overflow-hidden">
        <div className="h-full bg-accent transition-all duration-200" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Question Card */}
      {mode === 'flashcard' ? (
        <div className="space-y-4">
          <div className="perspective-1000">
            <div
              className={`vm-flip-grid vm-flip-inner ${flashcardRevealed ? 'is-flipped' : ''}`}
            >
              {/* Front Face */}
              <div
                aria-hidden={flashcardRevealed}
                inert={flashcardRevealed || undefined}
                onClick={() => setFlashcardRevealed(true)}
                className="vm-flip-face vm-flip-face-front vm-journal-card p-5 sm:p-7 flex flex-col items-center justify-center text-center gap-5 min-h-[240px] cursor-pointer select-none"
              >
                <div className="flex items-center justify-center gap-2">
                  <Badge tone="neutral">{currentQ.word.pos}</Badge>
                  {currentQ.word.category && currentQ.word.category !== '未分類' && (
                    <Badge tone="accent">{currentQ.word.category}</Badge>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-center gap-2">
                    <h2 className="font-serif text-3xl font-semibold tracking-[-0.015em] text-ink break-words">
                      {currentQ.word.term}
                    </h2>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakWithSettings(currentQ.word.term, settings);
                      }}
                      aria-label={t('study.play_audio')}
                      className="vm-btn-ghost vm-hit-44 min-w-[40px] min-h-[40px]"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                  {currentQ.word.phonetic && (
                    <p className="text-sm font-mono text-ink-muted">{currentQ.word.phonetic}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFlashcardRevealed(true);
                  }}
                  className="vm-btn-secondary w-full max-w-xs min-h-[48px] text-sm"
                >
                  {t('study.reveal_answer')}
                </button>
              </div>

              {/* Back Face */}
              <div
                aria-hidden={!flashcardRevealed}
                inert={!flashcardRevealed || undefined}
                onClick={() => setFlashcardRevealed(false)}
                className="vm-flip-face vm-flip-face-back rotate-y-180 vm-journal-card p-5 sm:p-7 flex flex-col items-center justify-center text-center gap-4 min-h-[240px] cursor-pointer select-none"
              >
                <div className="flex items-center justify-center gap-2">
                  <Badge tone="neutral">{currentQ.word.pos}</Badge>
                  <span className="font-serif text-lg font-medium text-ink-secondary">
                    {currentQ.word.term}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakWithSettings(currentQ.word.term, settings);
                    }}
                    aria-label={t('study.play_audio')}
                    className="vm-btn-ghost vm-hit-44 min-w-[36px] min-h-[36px]"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="w-full p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-2 text-center">
                  <p className="text-lg font-semibold text-ink">{currentDefDisplay}</p>
                  {currentQ.word.defEn && lang !== 'en' && (
                    <p className="text-xs text-ink-muted italic">{currentQ.word.defEn}</p>
                  )}
                  {currentQ.word.ex && (
                    <p className="text-xs text-ink-secondary leading-relaxed pt-1">
                      {currentQ.word.ex}
                    </p>
                  )}
                </div>

                <span className="text-[11px] text-ink-muted">{t('reader.fc_flip_back')}</span>
              </div>
            </div>
          </div>

          {flashcardRevealed && (
            <div className="grid grid-cols-4 gap-2 animate-enter">
              <button
                type="button"
                onClick={() => { applyAnswer(false, 1); handleNext(); }}
                className="vm-btn-danger min-h-[48px] text-xs"
              >
                {t('study.rate_again')}
              </button>
              <button
                type="button"
                onClick={() => { applyAnswer(true, 3); handleNext(); }}
                className="vm-btn-secondary min-h-[48px] text-xs"
              >
                {t('study.rate_hard')}
              </button>
              <button
                type="button"
                onClick={() => { applyAnswer(true, 4); handleNext(); }}
                className="vm-btn-secondary min-h-[48px] text-xs border-accent/50 text-accent-text"
              >
                {t('study.rate_good')}
              </button>
              <button
                type="button"
                onClick={() => { applyAnswer(true, 5); handleNext(); }}
                className="vm-btn-primary min-h-[48px] text-xs"
              >
                {t('study.rate_easy')}
              </button>
            </div>
          )}
        </div>
      ) : (
      <div className="vm-journal-card p-5 sm:p-7 space-y-6">
        {/* Prompt Header */}
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-2">
            <Badge tone="neutral">{currentQ.word.pos}</Badge>
            {currentQ.word.category && currentQ.word.category !== '未分類' && (
              <Badge tone="accent">{currentQ.word.category}</Badge>
            )}
          </div>

          {mode === 'listening' ? (
            <div className="py-2">
              <button
                type="button"
                onClick={() => speakWithSettings(currentQ.word.term, settings)}
                className="vm-btn-primary min-h-[52px] px-6 text-sm"
              >
                <Volume2 className="w-5 h-5" />
                <span>{t('study.play_audio')}</span>
              </button>
              {answered && (
                <h2 className="font-serif text-2xl font-semibold tracking-[-0.015em] text-ink mt-3">{currentQ.word.term}</h2>
              )}
            </div>
          ) : mode === 'cloze' ? (
            <div className="space-y-2">
              <p className="text-base font-medium text-ink leading-relaxed">
                {currentDefDisplay}
              </p>
              {currentQ.clozeSentence && (
                <p className="text-sm text-ink-secondary leading-relaxed">
                  {currentQ.clozeSentence}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-2">
                <h2 className="font-serif text-3xl font-semibold tracking-[-0.015em] text-ink break-words">
                  {currentQ.word.term}
                </h2>
                <button
                  type="button"
                  onClick={() => speakWithSettings(currentQ.word.term, settings)}
                  aria-label={t('study.play_audio')}
                  className="vm-btn-ghost min-w-[44px] min-h-[44px]"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              {currentQ.word.phonetic && (
                <p className="text-sm font-mono text-ink-muted">{currentQ.word.phonetic}</p>
              )}
            </div>
          )}
        </div>

        {/* Answer Area */}
        {mode === 'cloze' ? (
          <form onSubmit={handleSubmitSpelling} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                disabled={answered}
                autoFocus
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                placeholder={t('study.input_placeholder')}
                className="vm-input flex-1 px-3.5 min-h-[48px] text-base min-w-0"
              />
              {!answered && (
                <button type="submit" className="vm-btn-primary min-h-[48px] px-5 text-sm shrink-0">
                  {t('study.submit')}
                </button>
              )}
            </div>
          </form>
        ) : (
          /* Choice & Listening MCQ — live projected in settings.lang! */
          <div className="grid grid-cols-1 gap-2.5">
            {projectedOptions.map((optText, idx) => {
              const isRight = idx === currentQ.correctOptionIndex;
              const isPicked = idx === selectedOptionIdx;
              let style = 'bg-surface border-border-subtle hover:bg-surface-hover text-ink';
              if (answered) {
                if (isRight) style = 'bg-success-soft border-[var(--vm-success-border)] text-success font-semibold';
                else if (isPicked && !isCorrect) style = 'bg-danger-soft border-[var(--vm-danger-border)] text-danger';
                else style = 'bg-surface-subtle border-border-subtle text-ink-muted opacity-70';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answered}
                  onClick={() => handleSelectOption(idx)}
                  className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm flex items-center justify-between gap-3 transition cursor-pointer disabled:cursor-default ${style}`}
                >
                  <span className="break-words leading-snug">{optText}</span>
                  {answered && isRight && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  {answered && isPicked && !isCorrect && <XCircle className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Answer Feedback Banner */}
        {answered && (
          <div className="space-y-3 pt-2 border-t border-border-subtle animate-enter">
            <div
              className={`p-3 rounded-lg text-xs sm:text-sm flex flex-wrap items-center gap-2 ${
                isCorrect ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
              }`}
            >
              {isCorrect ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
              <span className="font-semibold">
                {isCorrect ? t('study.correct') : t('study.wrong')}
              </span>
              {(settings.showFeedbackInReview ?? true) && isCorrect && (
                <Badge tone="neutral">{speedTag(elapsedSec)}</Badge>
              )}
              {alsoValidDef && (
                <span className="text-xs opacity-90">{t('study.also_valid', { def: alsoValidDef })}</span>
              )}
            </div>

            {!isCorrect && (
              <p className="text-xs sm:text-sm text-ink-secondary">
                {mode === 'cloze' ? `${currentQ.word.term} — ` : ''}
                {t('study.correct_answer', { def: currentDefDisplay })}
              </p>
            )}

            {currentQ.word.ex && (
              <blockquote className="pl-3 border-l-2 border-border-strong text-xs sm:text-sm text-ink-secondary leading-relaxed">
                {currentQ.word.ex}
              </blockquote>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="vm-btn-primary w-full min-h-[48px] sm:min-h-[42px] text-sm"
            >
              <span>{currentIdx + 1 >= questions.length ? t('study.finish') : t('study.next_question')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
};
