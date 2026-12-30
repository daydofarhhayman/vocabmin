import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Send,
  Plus,
  Check,
  Loader2,
  BookOpen,
  Trash2,
  Bot,
  User,
  Volume2,
  Microscope,
  PenTool,
  Layers,
  Target,
  Wrench,
  Copy,
  ArrowRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  FolderPlus,
  RefreshCw,
  HelpCircle,
  Lightbulb,
  Award,
  Flame,
  ExternalLink
} from 'lucide-react';
import { Word, POS, AppSettings, Article, ViewTab, DailyStats } from '../types';
import { tts } from '../services/tts';
import { storage, getAllWordCategories, getLocalDateString } from '../services/storage';
import { normalizePos } from '../utils/pos';
import { MarkdownRenderer } from './MarkdownRenderer';
import { buildAIStudyContextStats } from '../utils/aiContext';
import { fetchWithTimeout, isAbortError } from '../utils/aiFetch';
import { AILoadingStatus } from './AILoadingStatus';
import { useI18n } from '../i18n';
import { WashiTape, BrushUnderline, BotanicalSprig, DailyMarginalia } from './ui';
import { getDailyPageDecor } from '../utils/dailyTheme';

interface AIAssistantViewProps {
  userUid?: string | null;
  settings?: AppSettings;
  existingWords: Word[];
  existingArticles?: Article[];
  dueWordsCount?: number;
  dailyStats?: DailyStats;
  onAddWords: (newWords: Partial<Word>[]) => any;
  onUpdateWordGroup: (oldTerm: string, updatedList: Partial<Word>[], category?: string) => any;
  onDeleteWordGroup: (term: string, skipConfirm?: boolean) => any;
  onBatchStandardizeWords: (updatedWords: Partial<Word>[]) => any;
  onDeduplicateWords: () => any;
  onClearAllWords?: () => any;
  onResetAllMastery?: () => any;
  onOpenCambridge: (term: string) => void;
  initialPrompt?: { id: string; text: string } | string | null;
  onClearInitialPrompt?: () => void;
  onSaveArticle?: (article: Article) => any;
  onOpenArticleInReader?: (article: Article) => any;
  onClearAllArticles?: () => any;
  onDeleteArticle?: (titleOrId: string) => any;
  onNavigateToTab?: (tab: ViewTab) => void;
  onUpdateTermCategory?: (term: string, category?: string) => any;
  onRecordQuizActivity?: () => void;
  onBatchUpdateTermsCategory?: (terms: string[], category?: string) => any;
  onAddCategory?: (cat: string) => any;
  onRenameCategory?: (oldCat: string, newCat: string) => any;
  onDeleteCategory?: (cat: string) => any;
  onRequestConfirm?: (config: {
    title: string;
    message: string;
    type?: 'danger' | 'warning' | 'info';
    confirmText?: string;
    onConfirm: () => void;
  }) => void;
}

type StudioTab = 'tutor' | 'xray' | 'clinic' | 'workshop' | 'quiz' | 'toolkit';

interface RecommendedWordItem {
  term: string;
  pos: POS;
  def: string;
  defEn: string;
  ex: string;
  exZh?: string;
  memoryTip?: string;
  cefrLevel?: string;
  category?: string;
}

interface TutorMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  recommendedWords?: RecommendedWordItem[];
  followUpSuggestions?: string[];
  isError?: boolean;
}

interface WordXRayResult {
  term: string;
  phonetic: string;
  pos: string;
  cefrLevel: string;
  coreDefZh: string;
  coreDefEn: string;
  nuanceAndVibe: string;
  etymology: string;
  memoryHook: string;
  collocations: { phrase: string; meaningZh: string; exampleEn: string }[];
  synonymsComparison: { word: string; nuanceZh: string; exampleEn: string }[];
  wordFamily: { term: string; pos: string; defZh: string }[];
  exampleSentences: { contextTag: string; en: string; zh: string }[];
}

interface WritingClinicResult {
  overallScore: number;
  overallCommentZh: string;
  correctedVersion: { text: string; translationZh: string; keyFixesNote: string };
  nativeNaturalVersion: { text: string; translationZh: string; highlightNote: string };
  advancedC1Version: { text: string; translationZh: string; highlightNote: string };
  diagnostics: {
    originalSpan: string;
    fixedSpan: string;
    issueType: string;
    explanationZh: string;
  }[];
  upgradedVocabulary: RecommendedWordItem[];
}

interface QuizQuestionItem {
  targetTerm: string;
  questionType: string;
  stemEn: string;
  stemTranslationZh: string;
  options: string[];
  correctIndex: number;
  explanationZh: string;
  collocationTip: string;
}

interface SmartCategoryGroup {
  category: string;
  terms: string[];
  reasonZh: string;
}

const DEFAULT_TUTOR_WELCOME_ID = 'welcome-v2';

const DEFAULT_TUTOR_WELCOME: TutorMessage = {
  id: DEFAULT_TUTOR_WELCOME_ID,
  role: 'model',
  content: '',
  followUpSuggestions: []
};

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({
  userUid,
  settings,
  existingWords,
  existingArticles = [],
  dueWordsCount = 0,
  dailyStats,
  onAddWords,
  onBatchStandardizeWords,
  onDeduplicateWords,
  onOpenCambridge,
  initialPrompt,
  onClearInitialPrompt,
  onBatchUpdateTermsCategory,
  onAddCategory,
  onRecordQuizActivity
}) => {
  const { t, lang } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'ai'), []);
  const tutorAbortRef = useRef<AbortController | null>(null);
  const xrayAbortRef = useRef<AbortController | null>(null);
  const clinicAbortRef = useRef<AbortController | null>(null);
  const workshopAbortRef = useRef<AbortController | null>(null);
  const quizAbortRef = useRef<AbortController | null>(null);
  const toolkitAbortRef = useRef<AbortController | null>(null);
  const quizRecordedRef = useRef<boolean>(false);
  const [enrichStatusMsg, setEnrichStatusMsg] = useState<string | null>(null);
  const [dedupStatusMsg, setDedupStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      tutorAbortRef.current?.abort();
      xrayAbortRef.current?.abort();
      clinicAbortRef.current?.abort();
      workshopAbortRef.current?.abort();
      quizAbortRef.current?.abort();
      toolkitAbortRef.current?.abort();
    };
  }, []);
  const storageScope = userUid || 'guest';
  const tutorStorageKey = `vocabmin_ai_studio_tutor_v2_${storageScope}`;

  const [activeTab, setActiveTab] = useState<StudioTab>('tutor');
  const [savedTermsToast, setSavedTermsToast] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Set of lowercase terms already in user's vocabulary
  const existingTermsSet = useMemo(() => {
    const set = new Set<string>();
    existingWords.forEach((w) => {
      if (w.term) set.add(w.term.trim().toLowerCase());
    });
    return set;
  }, [existingWords]);

  // Unique words summary for context
  const uniqueExistingWords = useMemo(() => {
    const map = new Map<string, Word>();
    existingWords.forEach((w) => {
      const key = w.term.trim().toLowerCase();
      if (!map.has(key)) map.set(key, w);
    });
    return Array.from(map.values());
  }, [existingWords]);

  // Match WordListView: a term is uncategorized only if NO entry for that term has a valid category
  const uncategorizedWords = useMemo(() => {
    const categorizedTerms = new Set<string>();
    existingWords.forEach((w) => {
      const cat = (w.category || '').trim();
      if (cat && cat !== '未分類') {
        categorizedTerms.add((w.term || '').trim().toLowerCase());
      }
    });
    return uniqueExistingWords.filter(
      (w) => !categorizedTerms.has((w.term || '').trim().toLowerCase())
    );
  }, [uniqueExistingWords, existingWords]);

  const incompleteWordsCount = useMemo(() => {
    return existingWords.filter(
      (w) => !w.defEn || !w.ex || !w.def || w.def.trim().toLowerCase() === w.term.trim().toLowerCase()
    ).length;
  }, [existingWords]);

  const duplicateEntriesCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    existingWords.forEach((w) => {
      const key = `${(w.term || '').trim().toLowerCase()}||${normalizePos(w.pos)}||${(w.def || '').trim().toLowerCase()}`;
      if (seen.has(key)) dups++;
      else seen.add(key);
    });
    return dups;
  }, [existingWords]);

  // ==========================================================================
  // 1. TUTOR STATE
  // ==========================================================================
  const [messages, setMessages] = useState<TutorMessage[]>(() => {
    try {
      const saved = localStorage.getItem(tutorStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [DEFAULT_TUTOR_WELCOME];
  });
  const [tutorInput, setTutorInput] = useState('');
  const [isTutorLoading, setIsTutorLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(tutorStorageKey, JSON.stringify(messages.slice(-30)));
    } catch {}
  }, [messages, tutorStorageKey]);

  useEffect(() => {
    const isInitialWelcomeOnly =
      messages.length === 1 && messages[0].id === DEFAULT_TUTOR_WELCOME_ID && !isTutorLoading;
    if (activeTab === 'tutor' && !isInitialWelcomeOnly) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, isTutorLoading, activeTab]);

  // ==========================================================================
  // 2. WORD X-RAY STATE
  // ==========================================================================
  const [xrayInput, setXrayInput] = useState('');
  const [xrayContext, setXrayContext] = useState('');
  const [isXrayLoading, setIsXrayLoading] = useState(false);
  const [xrayResult, setXrayResult] = useState<WordXRayResult | null>(null);
  const [xrayError, setXrayError] = useState<string | null>(null);

  // ==========================================================================
  // 3. WRITING CLINIC STATE
  // ==========================================================================
  const [clinicInput, setClinicInput] = useState('');
  const [clinicGoal, setClinicGoal] = useState<'general' | 'business' | 'academic' | 'casual'>('general');
  const [isClinicLoading, setIsClinicLoading] = useState(false);
  const [clinicResult, setClinicResult] = useState<WritingClinicResult | null>(null);
  const [clinicError, setClinicError] = useState<string | null>(null);

  // ==========================================================================
  // 4. VOCAB WORKSHOP STATE
  // ==========================================================================
  const [workshopTopic, setWorkshopTopic] = useState(() => t('aiStudio.workshop_default_topic'));
  const [workshopLevel, setWorkshopLevel] = useState<'A2' | 'B1' | 'B2' | 'C1' | 'C2'>('B2');
  const [workshopCount, setWorkshopCount] = useState<number>(6);
  const [isWorkshopLoading, setIsWorkshopLoading] = useState(false);
  const [workshopResult, setWorkshopResult] = useState<{
    themeTitle: string;
    themeSummary: string;
    SuggestedCategory: string;
    words: RecommendedWordItem[];
  } | null>(null);
  const [workshopError, setWorkshopError] = useState<string | null>(null);

  // ==========================================================================
  // 5. QUIZ COACH STATE
  // ==========================================================================
  const [quizSourceMode, setQuizSourceMode] = useState<'library' | 'custom'>('library');
  const [customQuizTopic, setCustomQuizTopic] = useState(() => t('aiStudio.quiz_default_topic'));
  const [isQuizLoading, setIsQuizLoading] = useState(false);
  const [quizTitle, setQuizTitle] = useState('');
  const [quizCoachIntro, setQuizCoachIntro] = useState('');
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestionItem[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [quizError, setQuizError] = useState<string | null>(null);

  // ==========================================================================
  // 6. SMART TOOLKIT STATE
  // ==========================================================================
  const [isCategorizing, setIsCategorizing] = useState(false);
  const [categoryPlan, setCategoryPlan] = useState<{
    summaryZh: string;
    groups: SmartCategoryGroup[];
  } | null>(null);
  const [appliedCategoryGroups, setAppliedCategoryGroups] = useState<Record<string, boolean>>({});
  const [isEnrichingLibrary, setIsEnrichingLibrary] = useState(false);
  const [toolkitStatusMsg, setToolkitStatusMsg] = useState<string | null>(null);

  const speak = (text: string) => {
    tts.speak(text, {
      rate: settings?.speechRate ?? 1.0,
      voiceURI: settings?.voiceURI
    });
  };

  const apiFetch = async (url: string, options: RequestInit = {}, externalSignal?: AbortSignal) => {
    const currentSettings = settings || storage.getLocalSettings(userUid || undefined);
    const apiKey = currentSettings?.geminiApiKey?.trim();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {})
    };
    if (apiKey) {
      headers['x-gemini-api-key'] = apiKey;
    }
    return fetchWithTimeout(url, {
      ...options,
      headers,
      timeoutMs: 45000,
      externalSignal
    });
  };

  // Handle initialPrompt if jumped from another screen
  useEffect(() => {
    const promptStr =
      typeof initialPrompt === 'string'
        ? initialPrompt.trim()
        : initialPrompt?.text?.trim() || '';
    if (promptStr) {
      setActiveTab('tutor');
      handleSendTutorPrompt(promptStr);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt]);

  const handleSaveSingleWord = (item: RecommendedWordItem) => {
    const cleanTerm = item.term.trim();
    if (!cleanTerm) return;
    const cleanCat = (item.category || '').trim();
    onAddWords([
      {
        term: cleanTerm,
        pos: normalizePos(item.pos),
        def: item.def.trim(),
        defEn: (item.defEn || '').trim(),
        ex: (item.ex || '').trim(),
        category: cleanCat && cleanCat !== '未分類' ? cleanCat : undefined
      }
    ]);
    setSavedTermsToast((prev) => ({ ...prev, [cleanTerm.toLowerCase()]: true }));
  };

  const handleCopyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // --------------------------------------------------------------------------
  // HANDLER 1: Tutor Chat
  // --------------------------------------------------------------------------
  const handleSendTutorPrompt = async (overrideText?: string) => {
    const promptText = (overrideText ?? tutorInput).trim();
    if (!promptText || isTutorLoading) return;

    if (!overrideText) setTutorInput('');

    const userMsg: TutorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: promptText
    };

    const historyForApi = messages
      .filter((m) => !m.isError && m.id !== 'welcome-v2')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setIsTutorLoading(true);
    tutorAbortRef.current?.abort();
    const controller = new AbortController();
    tutorAbortRef.current = controller;

    try {
      const studyStats = buildAIStudyContextStats(existingWords, dailyStats);
      const response = await apiFetch(
        '/api/ai/assistant',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'tutor',
            uiLang: settings?.lang || 'zh',
            userPrompt: promptText,
            messages: historyForApi,
            existingWordsSummary: studyStats.existingWordsSummary,
            screenContext: {
              currentTab: 'ai',
              totalWordsCount: studyStats.totalWordsCount,
              totalDefinitionsCount: studyStats.totalDefinitionsCount,
              dueWordsCount,
              dailyStreak: studyStats.dailyStreak,
              levelDistribution: studyStats.levelDistribution,
              categoryBreakdown: studyStats.categoryBreakdown,
              totalArticlesCount: existingArticles.length,
              allCategories: getAllWordCategories(existingWords, settings)
            }
          })
        },
        controller.signal
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || t('aiStudio.err_no_response'));
      }

      const replyText = typeof data.reply === 'string' ? data.reply.trim() : '';
      const recWords = Array.isArray(data.recommendedWords) ? data.recommendedWords : [];
      if (!replyText && recWords.length === 0) {
        throw new Error(data.error || t('aiStudio.err_empty_content'));
      }

      const modelMsg: TutorMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        content: replyText || t('aiStudio.err_fallback_words'),
        recommendedWords: recWords,
        followUpSuggestions: Array.isArray(data.followUpSuggestions) ? data.followUpSuggestions : []
      };

      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          content: `⚠️ **${t('aiStudio.err_conn_prefix')}**: ${err.message || t('aiStudio.err_conn_hint')}`,
          isError: true
        }
      ]);
    } finally {
      if (tutorAbortRef.current === controller) {
        setIsTutorLoading(false);
      }
    }
  };

  // --------------------------------------------------------------------------
  // HANDLER 2: Word X-Ray
  // --------------------------------------------------------------------------
  const handleRunWordXRay = async (overrideWord?: string) => {
    const wordToAnalyze = (overrideWord ?? xrayInput).trim();
    if (!wordToAnalyze || isXrayLoading) return;
    if (overrideWord) setXrayInput(overrideWord);

    setIsXrayLoading(true);
    setXrayError(null);
    xrayAbortRef.current?.abort();
    const controller = new AbortController();
    xrayAbortRef.current = controller;

    try {
      const response = await apiFetch(
        '/api/ai/assistant',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'word_xray',
            uiLang: settings?.lang || lang,
            targetWord: wordToAnalyze,
            contextSentence: xrayContext.trim()
          })
        },
        controller.signal
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.xray) {
        throw new Error(data.error || t('aiStudio.xray_err'));
      }
      setXrayResult(data.xray);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setXrayError(err.message || t('aiStudio.xray_err_key'));
    } finally {
      if (xrayAbortRef.current === controller) {
        setIsXrayLoading(false);
      }
    }
  };

  // --------------------------------------------------------------------------
  // HANDLER 3: Writing Clinic
  // --------------------------------------------------------------------------
  const handleRunWritingClinic = async () => {
    const text = clinicInput.trim();
    if (!text || isClinicLoading) return;

    setIsClinicLoading(true);
    setClinicError(null);
    clinicAbortRef.current?.abort();
    const controller = new AbortController();
    clinicAbortRef.current = controller;

    try {
      const response = await apiFetch(
        '/api/ai/assistant',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'writing_clinic',
            uiLang: settings?.lang || lang,
            writingText: text,
            writingGoal: clinicGoal
          })
        },
        controller.signal
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.clinic) {
        throw new Error(data.error || t('aiStudio.clinic_err'));
      }
      setClinicResult(data.clinic);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setClinicError(err.message || t('aiStudio.clinic_err_key'));
    } finally {
      if (clinicAbortRef.current === controller) {
        setIsClinicLoading(false);
      }
    }
  };

  // --------------------------------------------------------------------------
  // HANDLER 4: Vocab Workshop
  // --------------------------------------------------------------------------
  const handleRunWorkshop = async (overrideTopic?: string) => {
    const topic = (overrideTopic ?? workshopTopic).trim();
    if (!topic || isWorkshopLoading) return;
    if (overrideTopic) setWorkshopTopic(overrideTopic);

    setIsWorkshopLoading(true);
    setWorkshopError(null);
    workshopAbortRef.current?.abort();
    const controller = new AbortController();
    workshopAbortRef.current = controller;

    try {
      const response = await apiFetch(
        '/api/ai/assistant',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'vocab_workshop',
            uiLang: settings?.lang || lang,
            workshopTopic: topic,
            workshopLevel,
            workshopCount,
            existingWordsSummary: uniqueExistingWords.map((w) => w.term)
          })
        },
        controller.signal
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.workshop) {
        throw new Error(data.error || t('aiStudio.workshop_err'));
      }
      setWorkshopResult(data.workshop);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setWorkshopError(err.message || t('aiStudio.workshop_err_key'));
    } finally {
      if (workshopAbortRef.current === controller) {
        setIsWorkshopLoading(false);
      }
    }
  };

  // --------------------------------------------------------------------------
  // HANDLER 5: Quiz Coach
  // --------------------------------------------------------------------------
  const handleStartQuizCoach = async () => {
    if (isQuizLoading) return;
    setIsQuizLoading(true);
    setQuizError(null);
    setSelectedAnswers({});
    quizRecordedRef.current = false;
    quizAbortRef.current?.abort();
    const controller = new AbortController();
    quizAbortRef.current = controller;

    // Pick lowest-level / due words from user's library
    const candidateWords = [...uniqueExistingWords]
      .sort((a, b) => (a.level || 0) - (b.level || 0))
      .slice(0, 8)
      .map((w) => ({ term: w.term, pos: w.pos, def: w.def }));

    try {
      const response = await apiFetch(
        '/api/ai/assistant',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'quiz_coach',
            uiLang: settings?.lang || lang,
            quizWords: quizSourceMode === 'library' && candidateWords.length >= 2 ? candidateWords : [],
            userPrompt: quizSourceMode === 'custom' || candidateWords.length < 2 ? customQuizTopic : ''
          })
        },
        controller.signal
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.quiz || !Array.isArray(data.quiz.questions)) {
        throw new Error(data.error || t('aiStudio.quiz_err'));
      }
      setQuizTitle(data.quiz.quizTitle || t('aiStudio.quiz_default_title'));
      setQuizCoachIntro(data.quiz.coachIntroZh || '');
      setQuizQuestions(data.quiz.questions);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setQuizError(err.message || t('aiStudio.quiz_err_key'));
    } finally {
      if (quizAbortRef.current === controller) {
        setIsQuizLoading(false);
      }
    }
  };

  // --------------------------------------------------------------------------
  // HANDLER 6: Smart Toolkit (Categorize & Enrich)
  // --------------------------------------------------------------------------
  const handleRunSmartCategorize = async () => {
    if (isCategorizing || uncategorizedWords.length === 0) return;
    setIsCategorizing(true);
    setToolkitStatusMsg(null);
    setAppliedCategoryGroups({});
    toolkitAbortRef.current?.abort();
    const controller = new AbortController();
    toolkitAbortRef.current = controller;

    try {
      const response = await apiFetch(
        '/api/ai/assistant',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'smart_categorize',
            uiLang: settings?.lang || lang,
            existingWordsSummary: uncategorizedWords.slice(0, 45).map((w) => ({
              term: w.term,
              pos: w.pos,
              def: w.def
            })),
            screenContext: {
              allCategories: getAllWordCategories(existingWords, settings)
            }
          })
        },
        controller.signal
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.categorization) {
        throw new Error(data.error || t('aiStudio.toolkit_cat_err'));
      }
      setCategoryPlan(data.categorization);
    } catch (err: any) {
      if (isAbortError(err)) return;
      setToolkitStatusMsg(`⚠️ ${err.message || t('aiStudio.toolkit_analysis_err')}`);
    } finally {
      if (toolkitAbortRef.current === controller) {
        setIsCategorizing(false);
      }
    }
  };

  const handleApplyCategoryGroup = async (group: SmartCategoryGroup) => {
    if (!group.category || !Array.isArray(group.terms) || group.terms.length === 0) return;
    const res = await onBatchUpdateTermsCategory?.(group.terms, group.category);
    setAppliedCategoryGroups((prev) => ({ ...prev, [group.category]: true }));
    const actualCat = res?.category || group.category;
    const count = res?.affectedCount ?? group.terms.length;
    setToolkitStatusMsg(`✅ ${t('aiStudio.toolkit_cat_applied_one', { count, cat: actualCat })}`);
  };

  const handleApplyAllCategoryGroups = async () => {
    if (!categoryPlan?.groups) return;
    const assigned = new Set<string>();
    const nextMap: Record<string, boolean> = { ...appliedCategoryGroups };
    let totalApplied = 0;

    for (const group of categoryPlan.groups) {
      if (appliedCategoryGroups[group.category]) continue;
      const uniqueTerms = (group.terms || []).filter((t) => {
        const k = t.trim().toLowerCase();
        if (!k || assigned.has(k)) return false;
        assigned.add(k);
        return true;
      });
      if (uniqueTerms.length > 0) {
        const res = await onBatchUpdateTermsCategory?.(uniqueTerms, group.category);
        totalApplied += res?.affectedCount ?? uniqueTerms.length;
      }
      nextMap[group.category] = true;
    }

    setAppliedCategoryGroups(nextMap);
    setToolkitStatusMsg(`✅ ${t('aiStudio.toolkit_cat_applied_all', { count: totalApplied })}`);
  };

  const handleBatchEnrichMissing = async () => {
    const incompleteWords = existingWords.filter(
      (w) => !w.defEn || !w.ex || !w.def || w.def.trim().toLowerCase() === w.term.trim().toLowerCase()
    );
    if (incompleteWords.length === 0) {
      const msg = `✨ ${t('aiStudio.toolkit_enrich_clean')}`;
      setEnrichStatusMsg(msg);
      setToolkitStatusMsg(msg);
      return;
    }

    setIsEnrichingLibrary(true);
    setEnrichStatusMsg(null);
    setToolkitStatusMsg(null);
    toolkitAbortRef.current?.abort();
    const controller = new AbortController();
    toolkitAbortRef.current = controller;
    try {
      const response = await apiFetch(
        '/api/ai/enrich-library',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uiLang: settings?.lang || lang,
            words: incompleteWords.slice(0, 25)
          })
        },
        controller.signal
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.words)) {
        throw new Error(data.error || t('aiStudio.toolkit_enrich_err'));
      }
      onBatchStandardizeWords(data.words);
      const msg = `✅ ${t('aiStudio.toolkit_enrich_done', { count: data.words.length })}`;
      setEnrichStatusMsg(msg);
      setToolkitStatusMsg(msg);
    } catch (err: any) {
      if (isAbortError(err)) return;
      const msg = `⚠️ ${err.message || t('aiStudio.toolkit_enrich_err_generic')}`;
      setEnrichStatusMsg(msg);
      setToolkitStatusMsg(msg);
    } finally {
      if (toolkitAbortRef.current === controller) {
        setIsEnrichingLibrary(false);
      }
    }
  };

  const STUDIO_TABS: {
    id: StudioTab;
    label: string;
    sub: string;
    icon: React.ReactNode;
    badge?: string | number;
  }[] = [
    {
      id: 'tutor',
      label: t('aiStudio.tab_tutor'),
      sub: t('aiStudio.tab_tutor_sub'),
      icon: <Bot className="w-4 h-4" />
    },
    {
      id: 'xray',
      label: t('aiStudio.tab_xray'),
      sub: t('aiStudio.tab_xray_sub'),
      icon: <Microscope className="w-4 h-4" />
    },
    {
      id: 'clinic',
      label: t('aiStudio.tab_clinic'),
      sub: t('aiStudio.tab_clinic_sub'),
      icon: <PenTool className="w-4 h-4" />
    },
    {
      id: 'workshop',
      label: t('aiStudio.tab_workshop'),
      sub: t('aiStudio.tab_workshop_sub'),
      icon: <Layers className="w-4 h-4" />
    },
    {
      id: 'quiz',
      label: t('aiStudio.tab_quiz'),
      sub: t('aiStudio.tab_quiz_sub'),
      icon: <Target className="w-4 h-4" />
    },
    {
      id: 'toolkit',
      label: t('aiStudio.tab_toolkit'),
      sub: t('aiStudio.tab_toolkit_sub'),
      icon: <Wrench className="w-4 h-4" />,
      badge: uncategorizedWords.length > 0 ? uncategorizedWords.length : undefined
    }
  ];

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 pb-16 md:pb-12 pt-4 sm:pt-4 animate-enter">
      {/* Studio Hero Header & Mode Switcher — compact single-row strip on mobile (新A) */}
      <div className="vm-journal-card relative p-3 sm:p-5 mb-3 sm:mb-5 overflow-visible">
        <WashiTape
          variant={dailyDecor.washiVariant}
          className={`absolute -top-2.5 right-6 sm:right-10 w-16 sm:w-20 h-4.5 sm:h-5 ${dailyDecor.washiRotateClass} z-10`}
        />
        <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <img
              src="/vocabmin-icon.svg"
              alt="VocabMin AI"
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h1 className="relative inline-block font-serif text-base sm:text-xl font-semibold text-ink max-w-full pb-1">
                  <span className="truncate">{t('aiStudio.hero_title')}</span>
                  <BrushUnderline className="absolute left-0 -bottom-0.5 w-full h-2.5" />
                </h1>
                <BotanicalSprig
                  variant="small"
                  className="w-7 h-5 sm:w-9 sm:h-7 -mt-0.5 shrink-0 opacity-90"
                />
                <span className="hidden sm:inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] shrink-0">
                  Gemini AI
                </span>
              </div>
              <p className="text-xs sm:text-sm text-ink-muted mt-0.5 leading-snug">
                <span className="hidden md:inline">{t('aiStudio.hero_subtitle')}</span>
                <span className="inline-block font-hand text-[15px] sm:text-[17px] text-ink-secondary md:ml-2 leading-tight">
                  {t('aiStudio.hero_note')}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-ink-muted bg-surface-subtle px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl border border-border-subtle shrink-0">
            <BookOpen className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span className="tabular-nums">
              <strong className="text-ink">{uniqueExistingWords.length}</strong>{' '}
              {t('aiStudio.words_count', { count: uniqueExistingWords.length }).replace(String(uniqueExistingWords.length), '').trim()}
            </span>
            {uncategorizedWords.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('toolkit')}
                className="hidden sm:inline text-warn font-medium hover:underline cursor-pointer"
              >
                {t('aiStudio.uncat_count', { count: uncategorizedWords.length })}
              </button>
            )}
          </div>
        </div>

        {/* Mobile: single horizontal scrollable index-tab strip */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {STUDIO_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`vm-tab-index shrink-0 px-3 min-h-[38px] text-xs whitespace-nowrap ${
                  isActive ? 'vm-tab-index-active' : ''
                }`}
              >
                <span className="shrink-0">{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-warn-soft text-warn leading-none">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Desktop: 6-Mode Warm Paper Index Cards */}
        <div className="hidden md:grid md:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          {STUDIO_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-start p-3 rounded-xl border text-left transition cursor-pointer overflow-visible ${
                  isActive
                    ? 'bg-accent-soft text-ink border-accent'
                    : 'bg-surface-subtle text-ink-secondary border-border-subtle hover:bg-surface-hover'
                }`}
              >
                {isActive && (
                  <WashiTape
                    variant={dailyDecor.altWashiVariant}
                    className={`absolute -top-2 left-1/2 -translate-x-1/2 w-14 h-4 ${dailyDecor.altWashiRotateClass} z-10`}
                  />
                )}
                <div className="flex items-center justify-between w-full mb-1">
                  <div
                    className={`p-1.5 rounded-lg ${
                      isActive ? 'bg-accent text-accent-contrast' : 'bg-surface text-accent-text border border-border-subtle'
                    }`}
                  >
                    {tab.icon}
                  </div>
                  {tab.badge !== undefined && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-warn-soft text-warn">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <div className="font-semibold text-xs sm:text-sm leading-tight text-ink">{tab.label}</div>
                <div className="text-[11px] mt-0.5 line-clamp-1 text-ink-muted">
                  {tab.sub}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Honest Stage 1 Bilingual Banner for Advanced Structured Modules */}
      {lang === 'en' && activeTab !== 'tutor' && (
        <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-info-soft border border-[var(--vm-info-border)] text-xs text-info flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{t('ai.bilingual_note')}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: AI TUTOR CHAT */}
      {/* ==================================================================== */}
      {activeTab === 'tutor' && (
        <div className="vm-journal-card flex flex-col h-[calc(100dvh-256px)] min-h-[340px] md:h-[calc(100vh-290px)] md:min-h-[520px] overflow-hidden">
          {/* Top Bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-border-subtle flex items-center justify-between gap-2 bg-surface-subtle shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-success-solid animate-pulse shrink-0" />
              <span className="text-xs font-bold text-ink-secondary truncate">
                {t('aiStudio.tutor_bar')}
              </span>
            </div>
            <button
              onClick={() => setMessages([DEFAULT_TUTOR_WELCOME])}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold text-ink-muted hover:text-danger hover:bg-danger-soft transition-colors shrink-0 whitespace-nowrap"
              title={t('aiStudio.tutor_clear_title')}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('aiStudio.tutor_clear')}</span>
            </button>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {messages.map((msg) => {
              const isWelcome = msg.id === DEFAULT_TUTOR_WELCOME_ID;
              const displayContent = isWelcome ? t('aiStudio.welcome_content') : msg.content;
              const displayFollowUps = isWelcome
                ? [
                    t('aiStudio.welcome_sug_1'),
                    t('aiStudio.welcome_sug_2'),
                    t('aiStudio.welcome_sug_3')
                  ]
                : msg.followUpSuggestions;
              return (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'model' && (
                  <div className="w-8 h-8 rounded-xl bg-success-soft border border-[var(--vm-success-border)] text-success flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`min-w-0 flex-1 max-w-[88%] sm:max-w-[78%] space-y-3 ${
                    msg.role === 'user' ? 'flex flex-col items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`relative min-w-0 max-w-full break-words overflow-x-hidden px-4 py-3.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'vm-bubble-user'
                        : msg.isError
                        ? 'bg-danger-soft text-danger border border-[var(--vm-danger-border)] rounded-2xl'
                        : 'vm-bubble-ai'
                    }`}
                  >
                    {isWelcome && (
                      <div className="float-right ml-2 mb-1 pointer-events-none select-none opacity-85">
                        <DailyMarginalia
                          id={dailyDecor.doodleId}
                          className="w-11 h-9 sm:w-12 sm:h-10"
                        />
                      </div>
                    )}
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{displayContent}</p>
                    ) : (
                      <MarkdownRenderer content={displayContent} />
                    )}
                  </div>

                  {/* Recommended Words Cards (if any) */}
                  {msg.recommendedWords && msg.recommendedWords.length > 0 && (
                    <div className="min-w-0 w-full overflow-hidden bg-accent-soft border border-[var(--vm-border-strong)] rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-accent-text flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          {t('aiStudio.tutor_rec_title', { count: msg.recommendedWords.length })}
                        </span>
                        <button
                          onClick={() => {
                            msg.recommendedWords?.forEach((w) => handleSaveSingleWord(w));
                          }}
                          className="text-xs font-bold px-2.5 py-1 rounded-lg bg-accent text-accent-contrast hover:bg-accent transition-colors"
                        >
                          {t('aiStudio.tutor_rec_add_all')}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.recommendedWords.map((w, idx) => {
                          const key = w.term.trim().toLowerCase();
                          const isSaved = existingTermsSet.has(key) || savedTermsToast[key];
                          return (
                            <div
                              key={`${w.term}-${idx}`}
                              className="min-w-0 bg-surface p-3 rounded-xl border border-border-subtle flex flex-col justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-sm text-ink ">
                                      {w.term}
                                    </span>
                                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface-hover text-ink-secondary font-mono">
                                      {w.pos}
                                    </span>
                                    <button
                                      onClick={() => speak(w.term)}
                                      className="p-1 text-ink-muted hover:text-accent-text rounded"
                                      title={t('aiStudio.tutor_pronounce')}
                                    >
                                      <Volume2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  <button
                                    onClick={() => handleSaveSingleWord(w)}
                                    disabled={isSaved}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                                      isSaved
                                        ? 'bg-success-soft text-success '
                                        : 'bg-accent-soft text-accent-text hover:bg-accent hover:text-accent-contrast'
                                    }`}
                                  >
                                    {isSaved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                    <span>{isSaved ? t('aiStudio.tutor_saved') : t('aiStudio.tutor_save')}</span>
                                  </button>
                                </div>
                                <div className="text-xs font-semibold text-ink-secondary mt-1">
                                  {w.def}
                                </div>
                                {w.defEn && (
                                  <div className="text-[11px] text-ink-muted mt-0.5 line-clamp-2 break-words">
                                    {w.defEn}
                                  </div>
                                )}
                              </div>
                              {w.ex && (
                                <div className="text-[11px] text-ink-muted italic border-t border-border-subtle pt-1.5 break-words whitespace-normal">
                                  "{w.ex}"
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Follow-up Suggestion Pills */}
                  {msg.role === 'model' &&
                    displayFollowUps &&
                    displayFollowUps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {displayFollowUps.map((sug, i) => (
                          <button
                            key={i}
                            onClick={() => handleSendTutorPrompt(sug)}
                            disabled={isTutorLoading}
                            className="text-xs px-3 py-1.5 rounded-full bg-surface border border-border-subtle text-ink-secondary hover:border-[var(--vm-border-strong)] hover:text-accent-text transition-colors flex items-center gap-1"
                          >
                            <span>{sug}</span>
                            <ArrowRight className="w-3 h-3 opacity-60" />
                          </button>
                        ))}
                      </div>
                    )}
                </div>

                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-surface-hover text-ink-secondary flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
              );
            })}

            {isTutorLoading && (
              <AILoadingStatus
                label={t('aiStudio.tutor_thinking')}
                onCancel={() => {
                  tutorAbortRef.current?.abort();
                  setIsTutorLoading(false);
                }}
              />
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendTutorPrompt();
            }}
            className="p-3 sm:p-4 border-t border-border-subtle bg-surface-subtle "
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tutorInput}
                onChange={(e) => setTutorInput(e.target.value)}
                placeholder={t('aiStudio.tutor_placeholder')}
                className="flex-1 bg-surface border border-border-subtle rounded-2xl px-4 py-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent-soft"
              />
              <button
                type="submit"
                disabled={!tutorInput.trim() || isTutorLoading}
                className="px-5 py-3 rounded-2xl bg-accent hover:bg-accent disabled:opacity-40 text-accent-contrast font-bold text-sm flex items-center gap-2 shadow-sm transition-all shrink-0"
              >
                {isTutorLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span className="hidden sm:inline">{t('aiStudio.tutor_send')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: 單字 X 光室 (WORD X-RAY) */}
      {/* ==================================================================== */}
      {activeTab === 'xray' && (
        <div className="space-y-5">
          {/* Search & Quick Pick Bar */}
          <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm">
            <h2 className="text-base font-black text-ink flex items-center gap-2 mb-3">
              <Microscope className="w-5 h-5 text-accent-text" />
              <span>{t('aiStudio.xray_title')}</span>
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunWordXRay();
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-3"
            >
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-ink-muted mb-1">
                  {t('aiStudio.xray_word_label')}
                </label>
                <input
                  type="text"
                  value={xrayInput}
                  onChange={(e) => setXrayInput(e.target.value)}
                  placeholder={t('aiStudio.xray_word_ph')}
                  className="w-full bg-surface-subtle border border-border-subtle rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-accent-soft"
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-ink-muted mb-1">
                  {t('aiStudio.xray_ctx_label')}
                </label>
                <input
                  type="text"
                  value={xrayContext}
                  onChange={(e) => setXrayContext(e.target.value)}
                  placeholder={t('aiStudio.xray_ctx_ph')}
                  className="w-full bg-surface-subtle border border-border-subtle rounded-xl px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-soft"
                />
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={!xrayInput.trim() || isXrayLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-accent hover:bg-accent disabled:opacity-40 text-accent-contrast font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  {isXrayLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Microscope className="w-4 h-4" />
                  )}
                  <span>{t('aiStudio.xray_btn')}</span>
                </button>
              </div>
            </form>

            {/* Quick pick from user's own library */}
            {uniqueExistingWords.length > 0 && (
              <div className="mt-4 pt-3.5 border-t border-border-subtle flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-ink-muted">{t('aiStudio.xray_quick_label')}</span>
                <button
                  type="button"
                  onClick={() => {
                    const pick =
                      uniqueExistingWords[Math.floor(Math.random() * uniqueExistingWords.length)];
                    if (pick?.term) {
                      setXrayInput(pick.term);
                      handleRunWordXRay(pick.term);
                    }
                  }}
                  disabled={isXrayLoading}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg bg-accent-soft text-accent-text hover:bg-accent-soft transition-colors cursor-pointer"
                >
                  {t('aiStudio.xray_random_btn')}
                </button>
                {uniqueExistingWords.slice(0, 10).map((w) => (
                  <button
                    key={w.id}
                    onClick={() => handleRunWordXRay(w.term)}
                    disabled={isXrayLoading}
                    className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-surface-hover text-ink-secondary hover:bg-accent-soft hover:text-accent-text transition-colors"
                  >
                    {w.term}
                  </button>
                ))}
              </div>
            )}
          </div>

          {xrayError && (
            <div className="bg-danger-soft border border-[var(--vm-danger-border)] rounded-2xl p-4 text-sm text-danger flex items-start gap-2 overflow-hidden">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{xrayError}</span>
            </div>
          )}

          {isXrayLoading && (
            <AILoadingStatus
              label={t('aiStudio.xray_loading')}
              onCancel={() => {
                xrayAbortRef.current?.abort();
                setIsXrayLoading(false);
              }}
            />
          )}

          {xrayResult && !isXrayLoading && (
            <div className="space-y-4 animate-enter">
              {/* Hero Word Card */}
              <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border-subtle ">
                  <div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <h3 className="text-2xl sm:text-3xl font-black text-ink ">
                        {xrayResult.term}
                      </h3>
                      <span className="text-sm font-mono text-ink-muted ">
                        {xrayResult.phonetic}
                      </span>
                      <button
                        onClick={() => speak(xrayResult.term)}
                        className="p-2 rounded-xl bg-accent-soft text-accent-text hover:bg-accent-soft transition-colors"
                        title={t('aiStudio.xray_listen')}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-surface-hover text-ink-secondary ">
                        {xrayResult.pos}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-info-soft text-info">
                        {`CEFR ${String(xrayResult.cefrLevel || '').replace(/^CEFR\s*/i, '').trim()}`}
                      </span>
                    </div>
                    <div className="text-base sm:text-lg font-bold text-accent-text mt-2">
                      {xrayResult.coreDefZh}
                    </div>
                    <div className="text-xs sm:text-sm text-ink-muted mt-0.5">
                      {xrayResult.coreDefEn}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <button
                      onClick={() => onOpenCambridge(xrayResult.term)}
                      className="px-3 py-2 rounded-xl border border-border-subtle text-xs font-bold text-ink-secondary hover:bg-surface-subtle flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('aiStudio.xray_cambridge')}</span>
                    </button>
                    <button
                      onClick={() =>
                        handleSaveSingleWord({
                          term: xrayResult.term,
                          pos: normalizePos(xrayResult.pos),
                          def: xrayResult.coreDefZh,
                          defEn: xrayResult.coreDefEn,
                          ex: xrayResult.exampleSentences?.[0]?.en || ''
                        })
                      }
                      disabled={
                        existingTermsSet.has(xrayResult.term.trim().toLowerCase()) ||
                        savedTermsToast[xrayResult.term.trim().toLowerCase()]
                      }
                      className="px-4 py-2 rounded-xl bg-accent hover:bg-accent disabled:bg-success-solid text-accent-contrast text-xs font-bold flex items-center gap-1.5 shadow-sm"
                    >
                      {existingTermsSet.has(xrayResult.term.trim().toLowerCase()) ||
                      savedTermsToast[xrayResult.term.trim().toLowerCase()] ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>{t('aiStudio.xray_saved_lib')}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span>{t('aiStudio.xray_add_lib')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* 3 Core Pillars: Etymology, Memory Hook, Nuance */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
                  <div className="bg-warn-soft border border-[var(--vm-warn-border)] rounded-2xl p-4">
                    <div className="text-xs font-black text-warn flex items-center gap-1.5 mb-1.5">
                      <Lightbulb className="w-4 h-4" />
                      <span>{t('aiStudio.xray_memory_hook')}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                      {xrayResult.memoryHook}
                    </p>
                  </div>

                  <div className="bg-accent-soft border border-[var(--vm-border-strong)] rounded-2xl p-4">
                    <div className="text-xs font-black text-accent-text flex items-center gap-1.5 mb-1.5">
                      <Layers className="w-4 h-4" />
                      <span>{t('aiStudio.xray_etymology')}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                      {xrayResult.etymology}
                    </p>
                  </div>

                  <div className="bg-success-soft border border-[var(--vm-success-border)] rounded-2xl p-4">
                    <div className="text-xs font-black text-success flex items-center gap-1.5 mb-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span>{t('aiStudio.xray_nuance')}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                      {xrayResult.nuanceAndVibe}
                    </p>
                  </div>
                </div>
              </div>

              {/* Collocations & Synonyms Comparison */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Collocations */}
                <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm">
                  <h4 className="text-sm font-black text-ink mb-3 flex items-center gap-2">
                    <Flame className="w-4 h-4 text-orange-500" />
                    <span>{t('aiStudio.xray_collocations')}</span>
                  </h4>
                  <div className="space-y-2.5">
                    {xrayResult.collocations?.map((col, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-2xl bg-surface-subtle border border-border-subtle "
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-accent-text ">
                            {col.phrase}
                          </span>
                          <span className="text-xs font-semibold text-ink-secondary ">
                            {col.meaningZh}
                          </span>
                        </div>
                        <div className="text-xs text-ink-muted mt-1 italic">
                          "{col.exampleEn}"
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Synonyms Nuance Comparison */}
                <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm">
                  <h4 className="text-sm font-black text-ink mb-3 flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-accent-text" />
                    <span>{t('aiStudio.xray_synonyms')}</span>
                  </h4>
                  <div className="space-y-2.5">
                    {xrayResult.synonymsComparison?.map((syn, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-2xl bg-surface-subtle border border-border-subtle "
                      >
                        <div className="flex items-center justify-between mb-1">
                          <button
                            onClick={() => handleRunWordXRay(syn.word)}
                            className="font-bold text-sm text-accent-text hover:underline flex items-center gap-1"
                          >
                            <span>{syn.word}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                        <p className="text-xs text-ink-secondary ">{syn.nuanceZh}</p>
                        <p className="text-xs text-ink-muted mt-1 italic">
                          "{syn.exampleEn}"
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Example Sentences & Word Family */}
              <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4">
                <div>
                  <h4 className="text-sm font-black text-ink mb-3">
                    {t('aiStudio.xray_examples')}
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {xrayResult.exampleSentences?.map((ex, i) => (
                      <div
                        key={i}
                        className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-accent-soft text-accent-text ">
                              {ex.contextTag}
                            </span>
                            <button
                              onClick={() => speak(ex.en)}
                              className="text-ink-muted hover:text-accent-text"
                              title={t('aiStudio.xray_speak_ex')}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-xs sm:text-sm font-medium text-ink ">
                            {ex.en}
                          </p>
                        </div>
                        <p className="text-xs text-ink-muted mt-2 pt-2 border-t border-border-subtle ">
                          {ex.zh}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {xrayResult.wordFamily && xrayResult.wordFamily.length > 0 && (
                  <div className="pt-3 border-t border-border-subtle flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-ink-muted">{t('aiStudio.xray_word_family')}</span>
                    {xrayResult.wordFamily.map((wf, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleRunWordXRay(wf.term)}
                        className="px-3 py-1.5 rounded-xl bg-surface-hover text-xs hover:bg-accent-soft transition-colors"
                      >
                        <strong className="text-ink ">{wf.term}</strong>{' '}
                        <span className="text-ink-muted font-mono">({wf.pos})</span>{' '}
                        <span className="text-ink-secondary ">{wf.defZh}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: 寫作潤飾門診 (WRITING CLINIC) */}
      {/* ==================================================================== */}
      {activeTab === 'clinic' && (
        <div className="space-y-5">
          <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-ink flex items-center gap-2">
                  <PenTool className="w-5 h-5 text-accent-text" />
                  <span>{t('aiStudio.clinic_title')}</span>
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {t('aiStudio.clinic_sub')}
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-surface-hover p-1 rounded-xl self-start">
                {(
                  [
                    { id: 'general', label: t('aiStudio.clinic_goal_general') },
                    { id: 'business', label: t('aiStudio.clinic_goal_business') },
                    { id: 'academic', label: t('aiStudio.clinic_goal_academic') },
                    { id: 'casual', label: t('aiStudio.clinic_goal_casual') }
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setClinicGoal(g.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      clinicGoal === g.id
                        ? 'bg-surface text-accent-text shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={4}
              value={clinicInput}
              onChange={(e) => setClinicInput(e.target.value)}
              placeholder={t('aiStudio.clinic_ph')}
              className="w-full bg-surface-subtle border border-border-subtle rounded-2xl p-4 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-soft"
            />

            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-ink-muted font-semibold">{t('aiStudio.clinic_sample_label')}</span>
                {(lang === 'en'
                  ? [
                      'Thank you for help me yesterday, I will give you the report before Friday.',
                      'Because the weather is very bad, so our flight was delay for three hours.',
                      'More and more people think AI will replace traditional jobs in the future.'
                    ]
                  : [
                      'Thank you for help me yesterday, I will give you the report before Friday.',
                      'Because the weather is very bad, so our flight was delay for three hours.',
                      'More and more people think AI will 取代傳統工作 in the future.'
                    ]
                ).map((sample, i) => (
                  <button
                    key={i}
                    onClick={() => setClinicInput(sample)}
                    className="text-xs px-2.5 py-1 rounded-lg bg-surface-hover text-ink-secondary hover:bg-accent-soft hover:text-accent-text transition-colors"
                  >
                    {t('aiStudio.clinic_sample_n', { n: i + 1 })}
                  </button>
                ))}
              </div>

              <button
                onClick={handleRunWritingClinic}
                disabled={!clinicInput.trim() || isClinicLoading}
                className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent disabled:opacity-40 text-accent-contrast font-bold text-sm flex items-center gap-2 shadow-sm"
              >
                {isClinicLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{t('aiStudio.clinic_btn')}</span>
              </button>
            </div>
          </div>

          {isClinicLoading && (
            <AILoadingStatus
              label={t('aiStudio.clinic_loading')}
              onCancel={() => {
                clinicAbortRef.current?.abort();
                setIsClinicLoading(false);
              }}
            />
          )}

          {clinicError && (
            <div className="bg-danger-soft border border-[var(--vm-danger-border)] rounded-2xl p-4 text-sm text-danger ">
              {clinicError}
            </div>
          )}

          {clinicResult && !isClinicLoading && (
            <div className="space-y-4 animate-enter">
              {/* Score & Overall Feedback */}
              <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-success-soft border border-[var(--vm-success-border)] text-success flex flex-col items-center justify-center shrink-0">
                  <span className="text-xl font-black leading-none">{clinicResult.overallScore}</span>
                  <span className="text-[10px] opacity-80 mt-0.5">{t('aiStudio.clinic_score')}</span>
                </div>
                <div>
                  <h3 className="text-sm font-black text-ink mb-1">
                    {t('aiStudio.clinic_comment')}
                  </h3>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                    {clinicResult.overallCommentZh}
                  </p>
                </div>
              </div>

              {/* 3-Tier Rewrites */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    key: 'corrected',
                    badge: t('aiStudio.clinic_tier_1'),
                    color: 'emerald',
                    data: clinicResult.correctedVersion,
                    note: clinicResult.correctedVersion?.keyFixesNote
                  },
                  {
                    key: 'native',
                    badge: t('aiStudio.clinic_tier_2'),
                    color: 'indigo',
                    data: clinicResult.nativeNaturalVersion,
                    note: clinicResult.nativeNaturalVersion?.highlightNote
                  },
                  {
                    key: 'c1',
                    badge: t('aiStudio.clinic_tier_3'),
                    color: 'violet',
                    data: clinicResult.advancedC1Version,
                    note: clinicResult.advancedC1Version?.highlightNote
                  }
                ].map((tier) => (
                  <div
                    key={tier.key}
                    className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2.5">
                        <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-accent-soft text-accent-text ">
                          {tier.badge}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => speak(tier.data?.text || '')}
                            className="p-1.5 rounded-lg text-ink-muted hover:text-accent-text"
                            title={t('aiStudio.clinic_speak')}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleCopyText(tier.key, tier.data?.text || '')}
                            className="p-1.5 rounded-lg text-ink-muted hover:text-accent-text"
                            title={t('aiStudio.clinic_copy')}
                          >
                            {copiedKey === tier.key ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <p className="text-sm font-bold text-ink leading-relaxed">
                        {tier.data?.text}
                      </p>
                      <p className="text-xs text-ink-muted mt-2">
                        {tier.data?.translationZh}
                      </p>
                    </div>
                    {tier.note && (
                      <div className="pt-2.5 border-t border-border-subtle text-xs text-accent-text font-medium">
                        💡 {tier.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Error Diagnostics */}
              {clinicResult.diagnostics && clinicResult.diagnostics.length > 0 && (
                <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm">
                  <h4 className="text-sm font-black text-ink mb-3">
                    {t('aiStudio.clinic_diagnostics')}
                  </h4>
                  <div className="space-y-2.5">
                    {clinicResult.diagnostics.map((d, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-warn-soft text-warn ">
                              {d.issueType}
                            </span>
                            <span className="text-xs line-through text-danger font-medium">
                              {d.originalSpan}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
                            <span className="text-xs font-bold text-success ">
                              {d.fixedSpan}
                            </span>
                          </div>
                          <p className="text-xs text-ink-secondary ">
                            {d.explanationZh}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Upgraded Vocabulary to Save */}
              {clinicResult.upgradedVocabulary && clinicResult.upgradedVocabulary.length > 0 && (
                <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm">
                  <h4 className="text-sm font-black text-ink mb-3">
                    {t('aiStudio.clinic_upgraded')}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {clinicResult.upgradedVocabulary.map((w, i) => {
                      const key = w.term.trim().toLowerCase();
                      const isSaved = existingTermsSet.has(key) || savedTermsToast[key];
                      return (
                        <div
                          key={i}
                          className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sm text-ink ">
                                {w.term}
                              </span>
                              <button
                                onClick={() => handleSaveSingleWord(w)}
                                disabled={isSaved}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                                  isSaved
                                    ? 'bg-success-soft text-success'
                                    : 'vm-btn-primary'
                                }`}
                              >
                                {isSaved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                <span>{isSaved ? t('aiStudio.tutor_saved') : t('aiStudio.tutor_save')}</span>
                              </button>
                            </div>
                            <p className="text-xs font-semibold text-accent-text mt-1">
                              {w.pos} {w.def}
                            </p>
                            <p className="text-xs text-ink-muted mt-1 italic">"{w.ex}"</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: 主題生詞工坊 (VOCAB WORKSHOP) */}
      {/* ==================================================================== */}
      {activeTab === 'workshop' && (
        <div className="space-y-5">
          <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4">
            <h2 className="text-base font-black text-ink flex items-center gap-2">
              <Layers className="w-5 h-5 text-accent-text" />
              <span>{t('aiStudio.workshop_title')}</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <label className="block text-xs font-bold text-ink-muted mb-1">
                  {t('aiStudio.workshop_topic_label')}
                </label>
                <input
                  type="text"
                  value={workshopTopic}
                  onChange={(e) => setWorkshopTopic(e.target.value)}
                  placeholder={t('aiStudio.workshop_topic_ph')}
                  className="w-full bg-surface-subtle border border-border-subtle rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink "
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-ink-muted mb-1">{t('aiStudio.workshop_level_label')}</label>
                <select
                  value={workshopLevel}
                  onChange={(e) => setWorkshopLevel(e.target.value as any)}
                  className="w-full bg-surface-subtle border border-border-subtle rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink "
                >
                  <option value="A2">{t('aiStudio.workshop_lvl_a2')}</option>
                  <option value="B1">{t('aiStudio.workshop_lvl_b1')}</option>
                  <option value="B2">{t('aiStudio.workshop_lvl_b2')}</option>
                  <option value="C1">{t('aiStudio.workshop_lvl_c1')}</option>
                  <option value="C2">{t('aiStudio.workshop_lvl_c2')}</option>
                </select>
              </div>
              <div className="md:col-span-3 flex items-end gap-2">
                <select
                  value={workshopCount}
                  onChange={(e) => setWorkshopCount(Number(e.target.value))}
                  className="bg-surface-subtle border border-border-subtle rounded-xl px-3 py-2.5 text-sm font-semibold text-ink "
                >
                  <option value={4}>{t('aiStudio.workshop_count_unit', { n: 4 })}</option>
                  <option value={6}>{t('aiStudio.workshop_count_unit', { n: 6 })}</option>
                  <option value={8}>{t('aiStudio.workshop_count_unit', { n: 8 })}</option>
                </select>
                <button
                  onClick={() => handleRunWorkshop()}
                  disabled={!workshopTopic.trim() || isWorkshopLoading}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-accent hover:bg-accent disabled:opacity-40 text-accent-contrast font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm"
                >
                  {isWorkshopLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{t('aiStudio.workshop_btn')}</span>
                </button>
              </div>
            </div>

            {/* Topic Presets */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <span className="text-xs font-bold text-ink-muted">{t('aiStudio.workshop_presets_label')}</span>
              {[
                t('aiStudio.workshop_preset_1'),
                t('aiStudio.workshop_preset_2'),
                t('aiStudio.workshop_preset_3'),
                t('aiStudio.workshop_preset_4'),
                t('aiStudio.workshop_preset_5'),
                t('aiStudio.workshop_preset_6')
              ].map((preset) => (
                <button
                  key={preset}
                  onClick={() => handleRunWorkshop(preset)}
                  disabled={isWorkshopLoading}
                  className="text-xs px-3 py-1 rounded-full bg-surface-hover text-ink-secondary hover:bg-accent-soft hover:text-accent-text transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {isWorkshopLoading && (
            <AILoadingStatus
              label={t('aiStudio.workshop_loading')}
              onCancel={() => {
                workshopAbortRef.current?.abort();
                setIsWorkshopLoading(false);
              }}
            />
          )}

          {workshopError && (
            <div className="bg-danger-soft border border-[var(--vm-danger-border)] rounded-2xl p-4 text-sm text-danger">
              {workshopError}
            </div>
          )}

          {workshopResult && !isWorkshopLoading && (
            <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4 animate-enter">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-subtle ">
                <div>
                  <h3 className="text-lg font-black text-ink ">
                    {workshopResult.themeTitle}
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {workshopResult.themeSummary}
                  </p>
                </div>
                <button
                  onClick={() => {
                    const unifiedCat = workshopResult.SuggestedCategory || undefined;
                    if (unifiedCat) {
                      onAddCategory?.(unifiedCat);
                    }
                    workshopResult.words.forEach((w) =>
                      handleSaveSingleWord({
                        ...w,
                        category: unifiedCat || w.category || undefined
                      })
                    );
                  }}
                  className="px-4 py-2.5 rounded-xl bg-accent hover:bg-accent text-accent-contrast text-xs font-bold flex items-center gap-2 self-start sm:self-center shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('aiStudio.workshop_add_all', { count: workshopResult.words.length })}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {workshopResult.words.map((w, idx) => {
                  const key = w.term.trim().toLowerCase();
                  const isSaved = existingTermsSet.has(key) || savedTermsToast[key];
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-base font-black text-ink ">
                              {w.term}
                            </span>
                            <button
                              onClick={() => speak(w.term)}
                              className="p-1 text-ink-muted hover:text-accent-text"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-surface text-ink-secondary border border-border-subtle ">
                              {w.pos}
                            </span>
                          </div>
                          <button
                            onClick={() =>
                              handleSaveSingleWord({
                                ...w,
                                category: workshopResult.SuggestedCategory || w.category || undefined
                              })
                            }
                            disabled={isSaved}
                            className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1 ${
                              isSaved
                                ? 'bg-success-soft text-success '
                                : 'bg-accent text-accent-contrast hover:bg-accent'
                            }`}
                          >
                            {isSaved ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            <span>{isSaved ? t('aiStudio.tutor_saved') : t('aiStudio.xray_add_lib')}</span>
                          </button>
                        </div>

                        <div className="text-sm font-bold text-accent-text mt-1.5">
                          {w.def}
                        </div>
                        <div className="text-xs text-ink-muted mt-0.5">
                          {w.defEn}
                        </div>

                        {w.memoryTip && (
                          <div className="mt-2 text-xs bg-warn-soft text-warn px-3 py-1.5 rounded-xl">
                            💡 {t('aiStudio.workshop_memory_tip', { tip: w.memoryTip })}
                          </div>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-border-subtle text-xs space-y-0.5">
                        <p className="font-medium text-ink ">"{w.ex}"</p>
                        {w.exZh && <p className="text-ink-muted ">{w.exZh}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: 弱點隨堂考官 (QUIZ COACH) */}
      {/* ==================================================================== */}
      {activeTab === 'quiz' && (
        <div className="space-y-5">
          <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-ink flex items-center gap-2">
                  <Target className="w-5 h-5 text-accent-text" />
                  <span>{t('aiStudio.quiz_title')}</span>
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {t('aiStudio.quiz_sub')}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setQuizSourceMode('library')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                    quizSourceMode === 'library'
                      ? 'bg-accent text-accent-contrast border-accent'
                      : 'bg-surface-subtle text-ink-secondary border-border-subtle '
                  }`}
                >
                  {t('aiStudio.quiz_src_lib', { count: uniqueExistingWords.length })}
                </button>
                <button
                  onClick={() => setQuizSourceMode('custom')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                    quizSourceMode === 'custom'
                      ? 'bg-accent text-accent-contrast border-accent'
                      : 'bg-surface-subtle text-ink-secondary border-border-subtle '
                  }`}
                >
                  {t('aiStudio.quiz_src_custom')}
                </button>
              </div>
            </div>

            {quizSourceMode === 'custom' && (
              <input
                type="text"
                value={customQuizTopic}
                onChange={(e) => setCustomQuizTopic(e.target.value)}
                placeholder={t('aiStudio.quiz_topic_ph')}
                className="w-full bg-surface-subtle border border-border-subtle rounded-xl px-3.5 py-2.5 text-sm"
              />
            )}

            <button
              onClick={handleStartQuizCoach}
              disabled={isQuizLoading}
              className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent disabled:opacity-40 text-accent-contrast font-bold text-sm flex items-center gap-2 shadow-sm"
            >
              {isQuizLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>{quizQuestions.length > 0 ? t('aiStudio.quiz_btn_regen') : t('aiStudio.quiz_btn_start')}</span>
            </button>
          </div>

          {isQuizLoading && (
            <AILoadingStatus
              label={t('aiStudio.quiz_loading')}
              onCancel={() => {
                quizAbortRef.current?.abort();
                setIsQuizLoading(false);
              }}
            />
          )}

          {quizError && (
            <div className="bg-danger-soft border border-[var(--vm-danger-border)] rounded-xl p-4 text-sm text-danger">
              {quizError}
            </div>
          )}

          {quizQuestions.length > 0 && !isQuizLoading && (
            <div className="space-y-4 animate-enter">
              <div className="bg-accent-soft border border-[var(--vm-border-strong)] rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-accent-text ">
                    {quizTitle}
                  </h3>
                  {quizCoachIntro && (
                    <p className="text-xs text-accent-text mt-0.5">
                      {quizCoachIntro}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs font-black text-accent-text bg-surface px-3 py-1.5 rounded-xl">
                  <Award className="w-4 h-4" />
                  <span>
                    {t('aiStudio.quiz_score', {
                      score: Object.entries(selectedAnswers).filter(
                        ([qIdx, ansIdx]) => quizQuestions[Number(qIdx)]?.correctIndex === ansIdx
                      ).length,
                      total: quizQuestions.length
                    })}
                  </span>
                </div>
              </div>

              {quizQuestions.map((q, qIdx) => {
                const chosen = selectedAnswers[qIdx];
                const isAnswered = chosen !== undefined;
                return (
                  <div
                    key={qIdx}
                    className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-surface-hover text-ink-secondary ">
                        Q{qIdx + 1} • {q.questionType}
                      </span>
                      <button
                        onClick={() => speak(q.stemEn.replace(/_{2,}/g, q.options[q.correctIndex] || ''))}
                        className="text-xs text-ink-muted hover:text-accent-text flex items-center gap-1"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{t('aiStudio.quiz_speak_full')}</span>
                      </button>
                    </div>

                    <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                      {q.stemEn}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, oIdx) => {
                        const isCorrect = oIdx === q.correctIndex;
                        const isSelected = chosen === oIdx;
                        let btnStyle =
                          'bg-surface-subtle border-border-subtle text-ink hover:border-[var(--vm-border-strong)]';
                        if (isAnswered) {
                          if (isCorrect) {
                            btnStyle =
                              'bg-success-soft border-emerald-500 text-success font-bold';
                          } else if (isSelected) {
                            btnStyle =
                              'bg-danger-soft border-rose-500 text-danger ';
                          } else {
                            btnStyle = 'opacity-50 bg-surface-subtle border-border-subtle';
                          }
                        }

                        return (
                          <button
                            key={oIdx}
                            disabled={isAnswered}
                            onClick={() => {
                              setSelectedAnswers((prev) => {
                                const next = { ...prev, [qIdx]: oIdx };
                                if (
                                  !quizRecordedRef.current &&
                                  quizQuestions.length > 0 &&
                                  Object.keys(next).length >= quizQuestions.length
                                ) {
                                  quizRecordedRef.current = true;
                                  onRecordQuizActivity?.();
                                }
                                return next;
                              });
                            }}
                            className={`p-3 rounded-2xl border text-left text-sm flex items-center justify-between transition-all ${btnStyle}`}
                          >
                            <span>
                              <strong className="mr-2 font-mono">
                                {String.fromCharCode(65 + oIdx)}.
                              </strong>
                              {opt}
                            </span>
                            {isAnswered && isCorrect && (
                              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                            )}
                            {isAnswered && isSelected && !isCorrect && (
                              <XCircle className="w-4 h-4 text-danger shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {isAnswered && (
                      <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle space-y-2 text-xs sm:text-sm animate-enter">
                        <div className="font-bold text-ink ">
                          📖 {t('aiStudio.quiz_translation', { text: q.stemTranslationZh })}
                        </div>
                        <div className="text-ink-secondary leading-relaxed">
                          💡 <strong>{t('aiStudio.quiz_explanation')}</strong>
                          {q.explanationZh}
                        </div>
                        {q.collocationTip && (
                          <div className="text-accent-text font-semibold">
                            🔑 {t('aiStudio.quiz_collocation', { text: q.collocationTip })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 6: 字庫智慧整理 (SMART LIBRARY TOOLKIT) */}
      {/* ==================================================================== */}
      {activeTab === 'toolkit' && (
        <div className="space-y-5">
          <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-black text-ink flex items-center gap-2">
                <Wrench className="w-5 h-5 text-accent-text" />
                <span>{t('aiStudio.toolkit_title')}</span>
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {t('aiStudio.toolkit_sub')}
              </p>
            </div>

            {toolkitStatusMsg && (
              <div className="p-3.5 rounded-2xl bg-accent-soft border border-[var(--vm-border-strong)] text-xs sm:text-sm font-bold text-accent-text ">
                {toolkitStatusMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Tool 1: AI Auto Categorize */}
              <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-black text-ink ">
                      {t('aiStudio.toolkit_cat_title')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-warn-soft text-warn ">
                      {t('aiStudio.toolkit_cat_badge', { count: uncategorizedWords.length })}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {t('aiStudio.toolkit_cat_desc')}
                  </p>
                </div>
                <button
                  onClick={handleRunSmartCategorize}
                  disabled={isCategorizing || uncategorizedWords.length === 0}
                  className="w-full py-2.5 px-4 rounded-xl bg-accent hover:bg-accent disabled:opacity-40 text-accent-contrast text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  {isCategorizing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderPlus className="w-4 h-4" />
                  )}
                  <span>
                    {uncategorizedWords.length === 0
                      ? t('aiStudio.toolkit_cat_done')
                      : t('aiStudio.toolkit_cat_btn')}
                  </span>
                </button>
              </div>

              {/* Tool 2: Enrich Missing Definitions */}
              <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-black text-ink ">
                      {t('aiStudio.toolkit_enrich_title')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-accent-soft text-accent-text shrink-0">
                      {t('aiStudio.toolkit_enrich_badge', { count: incompleteWordsCount })}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {t('aiStudio.toolkit_enrich_desc')}
                  </p>
                </div>
                <div className="space-y-2">
                  <button
                    onClick={handleBatchEnrichMissing}
                    disabled={isEnrichingLibrary || existingWords.length === 0}
                    className="vm-btn-primary w-full py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    {isEnrichingLibrary ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>{t('aiStudio.toolkit_enrich_btn')}</span>
                  </button>
                  {isEnrichingLibrary && (
                    <AILoadingStatus
                      compact
                      label={t('aiStudio.toolkit_enrich_loading')}
                      onCancel={() => {
                        toolkitAbortRef.current?.abort();
                        setIsEnrichingLibrary(false);
                      }}
                    />
                  )}
                  {enrichStatusMsg && !isEnrichingLibrary && (
                    <div className="text-xs font-semibold text-accent-text bg-accent-soft border border-[var(--vm-border-strong)] rounded-xl px-3 py-2">
                      {enrichStatusMsg}
                    </div>
                  )}
                </div>
              </div>

              {/* Tool 3: Deduplicate */}
              <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-black text-ink ">
                      {t('aiStudio.toolkit_dedup_title')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-success-soft text-success shrink-0">
                      {t('aiStudio.toolkit_dedup_badge', { count: duplicateEntriesCount })}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {t('aiStudio.toolkit_dedup_desc')}
                  </p>
                </div>
                <div className="space-y-2">
                  <button
                    onClick={() => {
                      const res = onDeduplicateWords();
                      const removed = typeof res?.removedCount === 'number' ? res.removedCount : 0;
                      const msg =
                        removed > 0
                          ? `✅ ${t('aiStudio.toolkit_dedup_done', { count: removed })}`
                          : `✨ ${t('aiStudio.toolkit_dedup_clean')}`;
                      setDedupStatusMsg(msg);
                      setToolkitStatusMsg(msg);
                    }}
                    disabled={existingWords.length === 0}
                    className="w-full py-2.5 px-4 rounded-xl border border-border-strong text-ink-secondary hover:bg-surface-hover text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{t('aiStudio.toolkit_dedup_btn')}</span>
                  </button>
                  {dedupStatusMsg && (
                    <div className="text-xs font-semibold text-success bg-success-soft border border-[var(--vm-success-border)] rounded-xl px-3 py-2">
                      {dedupStatusMsg}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Categorization Plan Preview */}
          {categoryPlan && (
            <div className="bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm space-y-4 animate-enter">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle ">
                <div>
                  <h3 className="text-sm font-black text-ink ">
                    {t('aiStudio.toolkit_plan_title')}
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {categoryPlan.summaryZh}
                  </p>
                </div>
                <button
                  onClick={handleApplyAllCategoryGroups}
                  className="px-4 py-2 rounded-xl bg-accent hover:bg-accent text-accent-contrast text-xs font-bold flex items-center gap-1.5 self-start sm:self-center"
                >
                  <Check className="w-4 h-4" />
                  <span>{t('aiStudio.toolkit_plan_apply_all')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {categoryPlan.groups.map((grp, idx) => {
                  const isApplied = appliedCategoryGroups[grp.category];
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black text-accent-text ">
                            📁 {grp.category} ({grp.terms.length})
                          </span>
                          <button
                            onClick={() => handleApplyCategoryGroup(grp)}
                            disabled={isApplied}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                              isApplied
                                ? 'bg-success-soft text-success'
                                : 'vm-btn-primary'
                            }`}
                          >
                            {isApplied ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                            <span>{isApplied ? t('aiStudio.toolkit_plan_applied') : t('aiStudio.toolkit_plan_apply_one')}</span>
                          </button>
                        </div>
                        <p className="text-xs text-ink-muted mt-1">
                          {grp.reasonZh}
                        </p>
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {grp.terms.map((t, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-surface border border-border-subtle text-xs font-semibold text-ink-secondary "
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
