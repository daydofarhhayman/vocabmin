import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  Article,
  ArticleKeyWord,
  ArticleQuizQuestion,
  Word,
  POS,
  CEFRLevel,
  ArticleCategory,
  ReaderSettings,
  SentenceAnalysisData,
  WordAnalysisData,
  ArticleChatMessage,
  ArticleGrammarPoint,
  AppSettings
} from '../types';
import { storage, getAllWordCategories, getLocalDateString } from '../services/storage';
import { tts, FormattedVoiceOption } from '../services/tts';
import { fetchWithTimeout, isAbortError } from '../utils/aiFetch';
import { useDialogA11y } from '../utils/useDialogA11y';
import {
  BookOpen,
  Volume2,
  Plus,
  Check,
  Sparkles,
  Search,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  Settings2,
  HelpCircle,
  Wand2,
  Languages,
  Clock,
  FileText,
  Trash2,
  ExternalLink,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  Award,
  Sparkle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Bot,
  Send,
  Copy,
  X
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { MarkdownRenderer } from './MarkdownRenderer';
import { AILoadingStatus } from './AILoadingStatus';
import { WashiTape, BrushUnderline, BotanicalSprig, DailyMarginalia, CurvedArrow, SegmentedControl } from './ui';
import { getDailyPageDecor } from '../utils/dailyTheme';
import { computeSelectionTooltipPosition, type FloatingRect } from '../utils/floatingPosition';
import { useI18n } from '../i18n';
import { DEFAULT_ARTICLE_EN_META } from '../utils/defaultArticles';

interface ArticleReaderViewProps {
  userUid?: string;
  words: Word[];
  onAddWords: (newWords: Partial<Word>[]) => void;
  onOpenCambridge: (term: string) => void;
  onBackToHome?: () => void;
  initialArticleId?: string | null;
  onClearInitialArticleId?: () => void;
  onActiveArticleChange?: (articleId: string | null) => void;
  articles?: Article[];
  onArticlesChange?: (updated: Article[]) => void;
  onDeleteArticle?: (id: string) => void;
  onRestoreDefaultArticles?: () => void;
  appSettings?: AppSettings;
  externalReaderSettings?: ReaderSettings;
  onUpdateAppSettings?: (settings: Partial<AppSettings>) => void;
  onGlobalToast?: (msg: string) => void;
  categories?: string[];
  onAddCategory?: (categoryName: string) => void;
  onRequestConfirm?: (config: {
    title: string;
    message: string;
    type?: 'danger' | 'warning' | 'info' | 'success';
    confirmText?: string;
    onConfirm: () => void;
  }) => void;
}

interface InspectedWordData {
  term: string;
  pos: POS;
  def: string;
  defEn?: string;
  phonetic?: string;
  sentenceContext: string;
  example?: string;
  exampleZh?: string;
  existingWord?: Word;
  isLoading?: boolean;
  hasAILookup?: boolean;
  needsAILookup?: boolean;
  sourceLabel?: string;
  cambridgeBlocked?: boolean;
}

interface ImportedArticleMeta {
  subtitle?: string;
  author?: string;
  source?: string;
  summary?: string;
  keyVocabulary?: ArticleKeyWord[];
  quiz?: ArticleQuizQuestion[];
  grammarPoints?: ArticleGrammarPoint[];
}

const isValidChineseDefClient = (def: string | undefined, term: string): boolean => {
  if (!def || typeof def !== 'string') return false;
  const trimmed = def.trim();
  if (!trimmed) return false;
  const cleanTerm = term.trim().toLowerCase();
  if (trimmed.toLowerCase() === cleanTerm) return false;
  if (/^【[^】]+】$/.test(trimmed)) {
    const inner = trimmed.slice(1, -1).trim().toLowerCase();
    if (inner === cleanTerm || /^[a-zA-Z0-9\s'-]+$/.test(inner)) {
      return false;
    }
  }
  return true;
};

const extractLemmaCandidates = (rawToken: string): string[] => {
  const clean = rawToken.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').toLowerCase();
  if (!clean) return [];
  const candidates = [clean];
  // Possessive stripping
  if (clean.endsWith("'s") || clean.endsWith("’s")) {
    candidates.push(clean.slice(0, -2));
  }
  if (clean.length > 3 && clean.endsWith('s')) {
    if (clean.endsWith('ies') && clean.length > 4) candidates.push(clean.slice(0, -3) + 'y');
    if (clean.endsWith('es') && clean.length > 4) candidates.push(clean.slice(0, -2));
    if (!clean.endsWith('ss')) candidates.push(clean.slice(0, -1));
  }
  if (clean.length > 4 && clean.endsWith('ed')) {
    if (clean.endsWith('ied')) {
      candidates.push(clean.slice(0, -3) + 'y');
    } else {
      const stem = clean.slice(0, -2);
      candidates.push(stem);
      candidates.push(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        candidates.push(stem.slice(0, -1));
      }
    }
  }
  if (clean.length > 4 && clean.endsWith('ing')) {
    const stem = clean.slice(0, -3);
    candidates.push(stem);
    candidates.push(stem + 'e');
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      candidates.push(stem.slice(0, -1));
    }
  }
  return Array.from(new Set(candidates.filter(Boolean)));
};

const splitIntoParagraphs = (text: string): string[] => {
  if (!text || !text.trim()) return [];
  const normalized = text.replace(/\r\n/g, '\n').trim();
  const blocks = normalized.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (blocks.length === 1 && normalized.includes('\n') && normalized.length > 500) {
    return normalized.split(/\n/).map((p) => p.trim()).filter(Boolean);
  }
  return blocks;
};

export const ArticleReaderView: React.FC<ArticleReaderViewProps> = ({
  userUid,
  words,
  onAddWords,
  onOpenCambridge,
  onBackToHome,
  initialArticleId,
  onClearInitialArticleId,
  onActiveArticleChange,
  articles: externalArticles,
  onArticlesChange,
  onDeleteArticle,
  onRestoreDefaultArticles,
  appSettings,
  externalReaderSettings,
  onUpdateAppSettings,
  onGlobalToast,
  categories,
  onAddCategory,
  onRequestConfirm
}) => {
  const effectiveApiKey = appSettings?.geminiApiKey || storage.getLocalSettings(userUid)?.geminiApiKey;
  const effectiveMwApiKey =
    appSettings?.merriamWebsterApiKey || storage.getLocalSettings(userUid)?.merriamWebsterApiKey;

  // State: Articles List & Active Article
  const { t, lang } = useI18n();
  const dailyDecor = useMemo(() => getDailyPageDecor(getLocalDateString(), 'reader'), []);
  const [articles, setArticles] = useState<Article[]>(() => externalArticles || storage.getLocalArticles(userUid));
  const [activeArticleId, setActiveArticleId] = useState<string | null>(initialArticleId || null);
  const prevInitialArticleIdRef = useRef<string | null | undefined>(initialArticleId);

  // Sync active reading article with parent App so AI assistant knows exactly what is being read
  useEffect(() => {
    onActiveArticleChange?.(activeArticleId);
  }, [activeArticleId, onActiveArticleChange]);

  useEffect(() => {
    if (externalArticles) {
      setArticles(externalArticles);
    }
  }, [externalArticles]);

  useEffect(() => {
    const prev = prevInitialArticleIdRef.current;
    prevInitialArticleIdRef.current = initialArticleId;
    if (initialArticleId) {
      const list = externalArticles || storage.getLocalArticles(userUid);
      setArticles(list);
      setActiveArticleId(initialArticleId);
    } else if (prev && !initialArticleId) {
      tts.stop();
      setActiveArticleId(null);
    }
  }, [initialArticleId, externalArticles, userUid]);

  const openArticleWithTimestamp = (articleId: string) => {
    const nowTs = Date.now();
    setActiveArticleId(articleId);
    setArticles((prev) => {
      const updated = prev.map((a) =>
        a.id === articleId ? { ...a, lastReadTimestamp: nowTs } : a
      );
      storage.saveLocalArticles(updated, userUid);
      onArticlesChange?.(updated);
      return updated;
    });
  };

  const handleBackToShelf = () => {
    handleStopTTS();
    setActiveArticleId(null);
    onClearInitialArticleId?.();
  };

  const lastReadArticle = useMemo(() => {
    let best: Article | null = null;
    for (const art of articles) {
      const ts = art.lastReadTimestamp || 0;
      if (ts > 0 && (!best || ts > (best.lastReadTimestamp || 0))) {
        best = art;
      }
    }
    return best;
  }, [articles]);

  // State: Reader Settings
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() =>
    storage.getLocalReaderSettings(userUid)
  );
  useEffect(() => {
    setReaderSettings(storage.getLocalReaderSettings(userUid));
  }, [userUid]);
  useEffect(() => {
    if (externalReaderSettings) {
      readerSettingsRef.current = externalReaderSettings;
      setReaderSettings(externalReaderSettings);
    }
  }, [externalReaderSettings]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTopBarCollapsed, setIsTopBarCollapsed] = useState(false);

  // Available Voices from Web Speech API
  const [availableVoices, setAvailableVoices] = useState<FormattedVoiceOption[]>(() =>
    tts.getFormattedEnglishVoices(lang)
  );

  useEffect(() => {
    const updateVoices = () => {
      setAvailableVoices(tts.getFormattedEnglishVoices(lang));
    };
    updateVoices();
    const unsubscribe = tts.subscribeVoices(updateVoices);
    return unsubscribe;
  }, []);

  // Filter & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [levelFilter, setLevelFilter] = useState<string>('All');

  // Word Inspector Modal / Floating Card
  const [inspectedWord, setInspectedWord] = useState<InspectedWordData | null>(null);
  const [customDefEdit, setCustomDefEdit] = useState('');
  const [isEditingDef, setIsEditingDef] = useState(false);
  const [customExEdit, setCustomExEdit] = useState('');
  const [isEditingEx, setIsEditingEx] = useState(false);
  const [showOriginalContext, setShowOriginalContext] = useState(false);

  // Selected Text Lookup Pill
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [selectedSentenceContext, setSelectedSentenceContext] = useState<string>('');
  const [selectionPosition, setSelectionPosition] = useState<FloatingRect | null>(null);
  const selectionTooltipRef = useRef<HTMLDivElement>(null);
  const [selectionCoords, setSelectionCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom' } | null>(null);

  // Word Save Category & Inline Category Creation
  const [selectedSaveCategory, setSelectedSaveCategory] = useState<string>('');
  const [isAddingCategoryInReader, setIsAddingCategoryInReader] = useState(false);
  const [newCategoryNameInReader, setNewCategoryNameInReader] = useState('');

  // Sentence Analysis Drawer & Background Cache
  const [analyzedSentence, setAnalyzedSentence] = useState<SentenceAnalysisData | null>(null);
  const [cachedSentenceMap, setCachedSentenceMap] = useState<Record<string, SentenceAnalysisData>>(() =>
    storage.getLocalSentenceAnalyses(userUid)
  );

  // Cached Word Lookups (Background storage cache - instant and 0 quota)
  const [cachedWordMap, setCachedWordMap] = useState<Record<string, WordAnalysisData>>(() =>
    storage.getLocalWordAnalyses(userUid)
  );

  useEffect(() => {
    setCachedSentenceMap(storage.getLocalSentenceAnalyses(userUid));
    setCachedWordMap(storage.getLocalWordAnalyses(userUid));
  }, [userUid]);

  // AI Reading Companion / Assistant (AI 伴讀導師)
  const [isAIChatDrawerOpen, setIsAIChatDrawerOpen] = useState(false);
  const [articleChatMessages, setArticleChatMessages] = useState<ArticleChatMessage[]>([]);
  const [chatInputText, setChatInputText] = useState('');
  const [isChatSending, setIsChatSending] = useState(false);
  const [chatSelectedContext, setChatSelectedContext] = useState<string | null>(null);

  // Article Vocabulary / Drawer
  const [isVocabDrawerOpen, setIsVocabDrawerOpen] = useState(false);
  const [extractedKeywords, setExtractedKeywords] = useState<ArticleKeyWord[]>([]);
  const [isExtractingVocab, setIsExtractingVocab] = useState(false);

  // Quiz State
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [isQuizSubmitted, setIsQuizSubmitted] = useState(false);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);

  // Translation on demand State
  const [isTranslatingArticle, setIsTranslatingArticle] = useState(false);

  // Flashcards for saved words in article State
  const [isFlashcardOpen, setIsFlashcardOpen] = useState(false);
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [isFlashcardFlipped, setIsFlashcardFlipped] = useState(false);

  // Import / Custom Article Modal
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importTitle, setImportTitle] = useState('');
  const [importContent, setImportContent] = useState('');
  const [importLevel, setImportLevel] = useState<CEFRLevel>('B1');
  const [importCategory, setImportCategory] = useState<ArticleCategory>('Custom');
  const [importTranslation, setImportTranslation] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [isImportingByAI, setIsImportingByAI] = useState(false);
  const [importedArticleMeta, setImportedArticleMeta] = useState<ImportedArticleMeta | null>(null);

  // AI Generate Article Modal
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [genTopic, setGenTopic] = useState('');
  const [genLevel, setGenLevel] = useState<CEFRLevel>('B2');
  const [genCategory, setGenCategory] = useState<ArticleCategory>('Science');
  const [useUnmasteredWords, setUseUnmasteredWords] = useState(true);
  const [isGeneratingArticle, setIsGeneratingArticle] = useState(false);

  // TTS Read-Aloud State & Refs
  const [isPlayingTTS, setIsPlayingTTS] = useState(false);
  const [activeSpeechParagraph, setActiveSpeechParagraph] = useState<number | null>(null);
  const [activeSpeechSentenceId, setActiveSpeechSentenceId] = useState<string | null>(null);
  const ttsSessionRef = useRef<number>(0);
  const readerBodyRef = useRef<HTMLDivElement | null>(null);
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const activeArticleIdRef = useRef<string | null>(activeArticleId);
  useEffect(() => {
    activeArticleIdRef.current = activeArticleId;
  }, [activeArticleId]);
  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
    };
  }, []);
  const readerSettingsRef = useRef<ReaderSettings>(readerSettings);

  useEffect(() => {
    readerSettingsRef.current = readerSettings;
  }, [readerSettings]);

  const availableCategories = useMemo(
    () => (categories && categories.length > 0 ? categories : getAllWordCategories(words)),
    [categories, words]
  );

  // In-app Notification Toast State
  const [readerToast, setReaderToast] = useState<string | null>(null);
  const showReaderToast = (msg: string) => {
    if (onGlobalToast) {
      onGlobalToast(msg);
      return;
    }
    setReaderToast(msg);
    setTimeout(() => setReaderToast((curr) => (curr === msg ? null : curr)), 3000);
  };

  // Fast Word Map for Instant Lookup & Matching (also resolves inflected forms / lemmas)
  const wordLookupMap = useMemo(() => {
    const map = new Map<string, Word>();
    words.forEach((w) => {
      const clean = w.term.trim().toLowerCase();
      if (clean && !map.has(clean)) {
        map.set(clean, w);
      }
    });
    return map;
  }, [words]);

  const findLibraryWord = (rawToken: string): Word | undefined => {
    const candidates = extractLemmaCandidates(rawToken);
    for (const c of candidates) {
      const found = wordLookupMap.get(c);
      if (found) return found;
    }
    return undefined;
  };

  // Active Article Object
  const currentArticle = useMemo(() => {
    if (!activeArticleId) return null;
    return articles.find((a) => a.id === activeArticleId) || null;
  }, [articles, activeArticleId]);

  // Save Settings Helper (syncs speechRate/voiceURI back to global AppSettings)
  const updateSettings = (newSettings: Partial<ReaderSettings>) => {
    setReaderSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      readerSettingsRef.current = updated;
      storage.saveLocalReaderSettings(updated, userUid);
      storage.saveCloudReaderSettings(updated, userUid).catch(console.error);
      return updated;
    });
    if (onUpdateAppSettings && (newSettings.speechRate !== undefined || newSettings.voiceURI !== undefined)) {
      onUpdateAppSettings({
        ...(newSettings.speechRate !== undefined ? { speechRate: newSettings.speechRate } : {}),
        ...(newSettings.voiceURI !== undefined ? { voiceURI: newSettings.voiceURI } : {})
      });
    }
  };

  // Stop TTS on unmount or article change
  useEffect(() => {
    return () => {
      ttsSessionRef.current += 1;
      tts.stop();
      setIsPlayingTTS(false);
      setActiveSpeechParagraph(null);
      setActiveSpeechSentenceId(null);
    };
  }, [activeArticleId]);

  // Reset per-article drawers/modals & initialize AI Reading Companion when active article changes
  useEffect(() => {
    setInspectedWord(null);
    setAnalyzedSentence(null);
    setSelectedText(null);
    setSelectedSentenceContext('');
    setIsQuizOpen(false);
    setIsQuizSubmitted(false);
    setQuizAnswers({});
    setIsFlashcardOpen(false);
    setIsVocabDrawerOpen(false);
    // Abort any in-flight article chat request when switching articles (#8)
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsChatSending(false);

    if (currentArticle) {
      const validExistingVocab = Array.isArray(currentArticle.keyVocabulary)
        ? currentArticle.keyVocabulary.filter((k) => isValidChineseDefClient(k.def, k.term))
        : [];
      setExtractedKeywords(validExistingVocab);
      setArticleChatMessages([
        {
          id: 'init-welcome',
          role: 'model',
          content: t('reader.companion_welcome', { title: currentArticle.title, level: currentArticle.level, category: currentArticle.category, words: currentArticle.wordCount }),
          timestamp: Date.now()
        }
      ]);
    } else {
      setExtractedKeywords([]);
      setArticleChatMessages([]);
      setIsAIChatDrawerOpen(false);
    }
  }, [activeArticleId]);

  // Auto-scroll AI Reading Companion to newest message
  useEffect(() => {
    if (isAIChatDrawerOpen) {
      chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [articleChatMessages, isChatSending, isAIChatDrawerOpen]);

  // Handle Text Selection for Phrase / Idiom Lookup & AI Query (scoped to English article body)
  useEffect(() => {
    const updateSelectionFromDom = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        setSelectedText(null);
        setSelectedSentenceContext('');
        return;
      }

      const range = selection.getRangeAt(0);
      const containerEl = readerBodyRef.current;
      if (!containerEl || !containerEl.contains(range.commonAncestorContainer)) {
        setSelectedText(null);
        setSelectedSentenceContext('');
        return;
      }

      const anchorEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;
      if (anchorEl?.closest('[data-bilingual-zh="true"]')) {
        setSelectedText(null);
        setSelectedSentenceContext('');
        return;
      }

      // Remove trailing/leading whitespace and newlines so double-click selection doesn't highlight trailing spaces
      const rawText = selection.toString().trim();
      if (rawText && rawText.length >= 1 && rawText.length <= 250 && !rawText.includes('\n')) {
        const rect = range.getBoundingClientRect();
        const sentenceEl = anchorEl?.closest('[data-sentence]');
        const surroundingSentence = sentenceEl?.getAttribute('data-sentence') || rawText;
        setSelectedText(rawText);
        setSelectedSentenceContext(surroundingSentence);
        setSelectionPosition({
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        });
      } else {
        setSelectedText(null);
        setSelectedSentenceContext('');
      }
    };

    const handleScrollDismiss = () => {
      setSelectedText(null);
    };

    document.addEventListener('mouseup', updateSelectionFromDom);
    document.addEventListener('touchend', updateSelectionFromDom);
    window.addEventListener('scroll', handleScrollDismiss, true);
    return () => {
      document.removeEventListener('mouseup', updateSelectionFromDom);
      document.removeEventListener('touchend', updateSelectionFromDom);
      window.removeEventListener('scroll', handleScrollDismiss, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!selectedText || !selectionPosition || typeof window === 'undefined') {
      setSelectionCoords(null);
      return;
    }
    const el = selectionTooltipRef.current;
    const tooltipWidth = el?.offsetWidth || 280;
    const tooltipHeight = el?.offsetHeight || 40;
    setSelectionCoords(
      computeSelectionTooltipPosition({
        selectionRect: selectionPosition,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        tooltipWidth,
        tooltipHeight,
        gap: 10,
        padding: 10,
        topSafeInset: 16,
        bottomSafeInset: window.innerWidth < 1024 ? 72 : 16
      })
    );
  }, [selectedText, selectionPosition]);

  // Update Article in Local & Cloud Storage & State
  const handleUpdateArticle = (updatedArticle: Article) => {
    const updatedList = storage.saveArticle(updatedArticle, userUid);
    setArticles(updatedList);
    onArticlesChange?.(updatedList);
    storage.saveCloudArticle(updatedArticle, userUid).catch(console.error);
  };

  // Inspect Word Click with Instant Cache & Immediate AI/Dictionary Lookup
  const handleWordClick = async (rawWord: string, sentenceContext: string, forceRefresh = false) => {
    const cleanTerm = rawWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').trim();
    if (!cleanTerm || cleanTerm.length < 1) return;

    const lowerTerm = cleanTerm.toLowerCase();
    const existing = findLibraryWord(cleanTerm);
    const localWordCache = storage.getLocalWordAnalyses(userUid);
    const cachedAnalysis = !forceRefresh
      ? (cachedWordMap[lowerTerm] || localWordCache[lowerTerm])
      : null;

    setIsAddingCategoryInReader(false);
    setNewCategoryNameInReader('');
    setSelectedSaveCategory(existing?.category || '');

    // Do not interrupt active full-article or sentence TTS playback when tapping a word
    if (!isPlayingTTS) {
      tts.speak(cleanTerm, {
        rate: readerSettingsRef.current.speechRate || 1.0,
        voiceURI: readerSettingsRef.current.voiceURI
      });
    }

    // 1. If in user's library (including inflected lemma match), instant display
    if (existing) {
      const matchedCache =
        cachedWordMap[existing.term.toLowerCase()] ||
        localWordCache[existing.term.toLowerCase()] ||
        cachedAnalysis;
      setInspectedWord({
        term: existing.term,
        pos: existing.pos,
        def: existing.def,
        defEn: existing.defEn || matchedCache?.defEn || '',
        phonetic: matchedCache?.phonetic || '',
        example: existing.ex || matchedCache?.ex || '',
        exampleZh: matchedCache?.exZh || '',
        sentenceContext: sentenceContext.trim(),
        existingWord: existing,
        isLoading: false,
        hasAILookup: true,
        sourceLabel: t('reader.src_my_library')
      });
      setCustomDefEdit(existing.def);
      setIsEditingDef(false);
      setCustomExEdit(existing.ex || '');
      setIsEditingEx(false);
      setShowOriginalContext(false);
      return;
    }

    // 2. If cached in local storage (with valid Chinese definition), instant display (0 AI quota!)
    if (cachedAnalysis && isValidChineseDefClient(cachedAnalysis.def, cleanTerm)) {
      setInspectedWord({
        term: cleanTerm,
        pos: cachedAnalysis.pos || 'n.',
        def: cachedAnalysis.def,
        defEn: cachedAnalysis.defEn || '',
        phonetic: cachedAnalysis.phonetic || '',
        example: cachedAnalysis.ex || '',
        exampleZh: cachedAnalysis.exZh || '',
        sentenceContext: sentenceContext.trim(),
        existingWord: undefined,
        isLoading: false,
        hasAILookup: true,
        sourceLabel: t('reader.src_local_cache')
      });
      setCustomDefEdit(cachedAnalysis.def);
      setIsEditingDef(false);
      setCustomExEdit(cachedAnalysis.ex || '');
      setIsEditingEx(false);
      setShowOriginalContext(false);
      return;
    }

    // 2.5 Check current article pre-extracted keyVocabulary before spending AI quota
    const articleVocabHit = !forceRefresh
      ? currentArticle?.keyVocabulary?.find(
          (k) =>
            k.term.trim().toLowerCase() === lowerTerm &&
            isValidChineseDefClient(k.def, k.term)
        )
      : undefined;
    if (articleVocabHit) {
      setInspectedWord({
        term: articleVocabHit.term,
        pos: (articleVocabHit.pos as POS) || 'n.',
        def: articleVocabHit.def,
        defEn: articleVocabHit.defEn || '',
        phonetic: '',
        example: articleVocabHit.ex || sentenceContext.trim(),
        exampleZh: '',
        sentenceContext: sentenceContext.trim(),
        existingWord: undefined,
        isLoading: false,
        hasAILookup: true,
        sourceLabel: t('reader.src_article_vocab')
      });
      setCustomDefEdit(articleVocabHit.def);
      setIsEditingDef(false);
      setCustomExEdit(articleVocabHit.ex || sentenceContext.trim());
      setIsEditingEx(false);
      setShowOriginalContext(false);
      return;
    }

    // 3. Brand-new word tapped by user: respect autoAILookup setting!
    if (!appSettings?.autoAILookup) {
      setInspectedWord({
        term: cleanTerm,
        pos: 'n.',
        def: '',
        defEn: '',
        phonetic: '',
        example: '',
        exampleZh: '',
        sentenceContext: sentenceContext.trim(),
        existingWord: undefined,
        isLoading: false,
        hasAILookup: false,
        needsAILookup: true
      });
      setCustomDefEdit('');
      setIsEditingDef(false);
      setCustomExEdit(sentenceContext.trim());
      setIsEditingEx(false);
      setShowOriginalContext(false);
      return;
    }

    setInspectedWord({
      term: cleanTerm,
      pos: 'n.',
      def: '',
      defEn: '',
      phonetic: '',
      example: '',
      exampleZh: '',
      sentenceContext: sentenceContext.trim(),
      existingWord: undefined,
      isLoading: true,
      hasAILookup: true,
      needsAILookup: false
    });
    setCustomDefEdit('');
    setIsEditingDef(false);
    setCustomExEdit('');
    setIsEditingEx(false);
    setShowOriginalContext(false);

    try {
      const res = await fetch('/api/ai/article-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {}),
          ...(effectiveMwApiKey ? { 'x-mw-api-key': effectiveMwApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          word: cleanTerm,
          sentence: sentenceContext,
          forceRefresh,
          apiKey: effectiveApiKey,
          mwApiKey: effectiveMwApiKey
        })
      });

      if (res.ok) {
        const data = await res.json();
        const validDef = isValidChineseDefClient(data.def, cleanTerm) ? data.def.trim() : '';
        const analysisData: WordAnalysisData = {
          term: data.term || cleanTerm,
          pos: (data.pos as POS) || 'n.',
          def: validDef,
          defEn: data.defEn || '',
          phonetic: data.phonetic || '',
          ex: data.ex || sentenceContext.trim() || '',
          exZh: data.exZh || '',
          fromCache: data.fromCache || false,
          cachedAt: Date.now()
        };

        // Cache in background only if Chinese definition is valid
        if (validDef) {
          storage.saveWordAnalysis(cleanTerm, analysisData, userUid);
          setCachedWordMap((prev) => ({ ...prev, [lowerTerm]: analysisData }));
        }

        setInspectedWord((prev) => {
          if (!prev || prev.term.toLowerCase() !== lowerTerm) return prev;
          return {
            ...prev,
            term: analysisData.term,
            pos: analysisData.pos,
            def: validDef,
            defEn: analysisData.defEn,
            phonetic: analysisData.phonetic,
            example: analysisData.ex,
            exampleZh: analysisData.exZh,
            isLoading: false,
            needsAILookup: !validDef,
            hasAILookup: true,
            sourceLabel: data.sourceLabel || (data.fromCache ? t('reader.src_cache_short') : t('reader.src_ai_dict')),
            cambridgeBlocked: Boolean(data.cambridgeBlocked)
          };
        });
        setCustomDefEdit(validDef);
        setCustomExEdit(analysisData.ex || '');
      } else {
        setInspectedWord((prev) =>
          prev ? { ...prev, isLoading: false, needsAILookup: true } : null
        );
      }
    } catch (err) {
      console.error('AI Word lookup error:', err);
      setInspectedWord((prev) =>
        prev ? { ...prev, isLoading: false, needsAILookup: true } : null
      );
    }
  };

  // Re-query word with AI — always fires regardless of autoAILookup setting (manual intent)
  const handleAILookupForCurrentWord = async () => {
    if (!inspectedWord) return;
    const cleanTerm = inspectedWord.term;
    const lowerTerm = cleanTerm.toLowerCase();

    // Show loading state immediately
    setInspectedWord((prev) =>
      prev ? { ...prev, isLoading: true, needsAILookup: false } : null
    );

    try {
      const res = await fetch('/api/ai/article-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {}),
          ...(effectiveMwApiKey ? { 'x-mw-api-key': effectiveMwApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          word: cleanTerm,
          sentence: inspectedWord.sentenceContext,
          forceRefresh: true,
          apiKey: effectiveApiKey,
          mwApiKey: effectiveMwApiKey
        })
      });

      if (res.ok) {
        const data = await res.json();
        const validDef = isValidChineseDefClient(data.def, cleanTerm) ? data.def.trim() : '';
        const analysisData: WordAnalysisData = {
          term: data.term || cleanTerm,
          pos: (data.pos as POS) || 'n.',
          def: validDef,
          defEn: data.defEn || '',
          phonetic: data.phonetic || '',
          ex: data.ex || inspectedWord.sentenceContext || '',
          exZh: data.exZh || '',
          fromCache: false,
          cachedAt: Date.now()
        };

        if (validDef) {
          storage.saveWordAnalysis(cleanTerm, analysisData, userUid);
          setCachedWordMap((prev) => ({ ...prev, [lowerTerm]: analysisData }));
        }

        setInspectedWord((prev) =>
          prev ? {
            ...prev,
            term: analysisData.term,
            pos: analysisData.pos,
            def: validDef,
            defEn: analysisData.defEn,
            phonetic: analysisData.phonetic,
            example: analysisData.ex,
            exampleZh: analysisData.exZh,
            isLoading: false,
            needsAILookup: !validDef,
            hasAILookup: true,
            sourceLabel: data.sourceLabel || t('reader.src_ai_dict'),
            cambridgeBlocked: Boolean(data.cambridgeBlocked)
          } : null
        );
        setCustomDefEdit(validDef);
        setCustomExEdit(analysisData.ex || '');
      } else {
        setInspectedWord((prev) => prev ? { ...prev, isLoading: false, needsAILookup: true } : null);
      }
    } catch (err) {
      console.error('AI Word lookup error:', err);
      setInspectedWord((prev) => prev ? { ...prev, isLoading: false, needsAILookup: true } : null);
    }
  };

  // Send message to AI Reading Companion
  const handleSendArticleChat = async (customPrompt?: string, contextOverride?: string, isRetry = false) => {
    if (!currentArticle || isChatSending) return;
    const promptToSend = (customPrompt || chatInputText).trim();
    const ctx = contextOverride !== undefined ? contextOverride : chatSelectedContext;
    if (!promptToSend && !ctx) return;

    const userMsgContent = promptToSend || (ctx ? t('reader.companion_ask_ctx', { ctx }) : t('reader.companion_ask_guide'));
    const requestArticleId = currentArticle.id;

    let baseHistory = articleChatMessages;
    let newHistory: ArticleChatMessage[];
    let priorHistoryForApi: ArticleChatMessage[];
    if (isRetry) {
      // Remove trailing error notice so retry replaces it cleanly without duplicating user bubble
      const last = baseHistory[baseHistory.length - 1];
      if (last && last.role === 'model' && last.id.startsWith('err-')) {
        baseHistory = baseHistory.slice(0, -1);
      }
      newHistory = baseHistory;
      // Exclude trailing user message since `userPrompt` carries the retried prompt (#8)
      const lastMsg = baseHistory[baseHistory.length - 1];
      priorHistoryForApi =
        lastMsg && lastMsg.role === 'user' && lastMsg.content.trim() === userMsgContent
          ? baseHistory.slice(0, -1)
          : baseHistory;
    } else {
      const userMsg: ArticleChatMessage = {
        id: `usr-${Date.now()}`,
        role: 'user',
        content: userMsgContent,
        timestamp: Date.now(),
        highlightedSentence: ctx || undefined
      };
      priorHistoryForApi = baseHistory;
      newHistory = [...baseHistory, userMsg];
      setChatInputText('');
      setChatSelectedContext(null);
    }

    const cleanPriorMessages = priorHistoryForApi
      .filter((m) => m.id !== 'init-welcome' && !m.id.startsWith('err-') && m.content.trim())
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    setArticleChatMessages(newHistory);
    setIsChatSending(true);

    try {
      const res = await fetchWithTimeout('/api/ai/article-chat', {
        method: 'POST',
        timeoutMs: 45000,
        externalSignal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          article: {
            title: currentArticle.title,
            subtitle: currentArticle.subtitle,
            author: currentArticle.author,
            source: currentArticle.source,
            summary: currentArticle.summary,
            level: currentArticle.level,
            category: currentArticle.category,
            content: currentArticle.content,
            translationZh: currentArticle.translationZh
          },
          messages: cleanPriorMessages,
          userPrompt: userMsgContent,
          selectedContext: ctx || undefined,
          apiKey: effectiveApiKey
        })
      });

      // Ignore stale responses if the user switched articles or cancelled/started a new request (#8)
      if (activeArticleIdRef.current !== requestArticleId || chatAbortRef.current !== controller) {
        return;
      }

      const data = await res.json().catch(() => ({}));
      const replyText = typeof data?.reply === 'string' ? data.reply.trim() : '';
      const sugWords = Array.isArray(data?.suggestedWords) ? data.suggestedWords : [];
      if (res.ok && (replyText || sugWords.length > 0)) {
        const modelMsg: ArticleChatMessage = {
          id: `mod-${Date.now()}`,
          role: 'model',
          content: replyText || t('reader.companion_fallback_words'),
          timestamp: Date.now(),
          suggestedWords: sugWords
        };
        setArticleChatMessages([...newHistory, modelMsg]);
      } else {
        const errorMsg: ArticleChatMessage = {
          id: `err-${Date.now()}`,
          role: 'model',
          content: data?.error || data?.reply || t('reader.companion_err_reply'),
          timestamp: Date.now()
        };
        setArticleChatMessages([...newHistory, errorMsg]);
      }
    } catch (e: any) {
      if (activeArticleIdRef.current !== requestArticleId || chatAbortRef.current !== controller) {
        return;
      }
      if (isAbortError(e)) {
        if (controller.signal.aborted) {
          return;
        }
        const timeoutMsg: ArticleChatMessage = {
          id: `err-${Date.now()}`,
          role: 'model',
          content: t('reader.companion_timeout'),
          timestamp: Date.now()
        };
        setArticleChatMessages([...newHistory, timeoutMsg]);
        return;
      }
      console.error('Article chat error:', e);
      const isTimeoutMsg = /timeout|timed out|逾時/i.test(String(e?.message || ''));
      const errorMsg: ArticleChatMessage = {
        id: `err-${Date.now()}`,
        role: 'model',
        content: isTimeoutMsg
          ? t('reader.companion_timeout')
          : (e?.message ? t('reader.companion_conn_err', { msg: e.message }) : t('reader.companion_server_err')),
        timestamp: Date.now()
      };
      setArticleChatMessages([...newHistory, errorMsg]);
    } finally {
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
        setIsChatSending(false);
      }
    }
  };

  // Quick Save Word to Library
  const handleSaveInspectedWord = () => {
    if (!inspectedWord || !currentArticle) return;

    const termToSave = inspectedWord.term.trim();
    const candidateDef = isEditingDef ? customDefEdit.trim() : (inspectedWord.def || '').trim();
    if (!isValidChineseDefClient(candidateDef, termToSave)) {
      setIsEditingDef(true);
      showReaderToast(`⚠️ ${t('reader.toast_need_def')}`);
      return;
    }

    const defToSave = candidateDef;
    const exToSave = isEditingEx && customExEdit.trim()
      ? customExEdit.trim()
      : (inspectedWord.example || inspectedWord.sentenceContext || `Context from article: ${currentArticle.title}`);
    const cleanLower = termToSave.toLowerCase();

    // Check if exact (term + pos + def) is already in words
    const existingEntries = words.filter(
      (w) => w.term.trim().toLowerCase() === cleanLower
    );
    const isExactDefAlreadyInLib = existingEntries.some(
      (w) =>
        (w.pos || '').trim().toLowerCase() === (inspectedWord.pos || '').trim().toLowerCase() &&
        w.def.trim().toLowerCase() === defToSave.trim().toLowerCase()
    );

    if (isExactDefAlreadyInLib) {
      // Just record to article saved terms if not recorded
      if (!currentArticle.savedWordTerms.some((t) => t.toLowerCase() === cleanLower)) {
        const updatedSaved = [...currentArticle.savedWordTerms, termToSave];
        handleUpdateArticle({
          ...currentArticle,
          savedWordTerms: updatedSaved
        });
      }
      setInspectedWord(null);
      return;
    }

    // Create new word with concise flashcard example sentence & chosen category
    const newWord: Partial<Word> = {
      term: termToSave,
      pos: inspectedWord.pos,
      def: defToSave,
      defEn: inspectedWord.defEn || '',
      ...(inspectedWord.phonetic ? { phonetic: inspectedWord.phonetic } : {}),
      ex: exToSave,
      category: selectedSaveCategory.trim() || undefined,
      level: 0,
      interval: 1,
      easeFactor: 2.5
    };

    onAddWords([newWord]);

    // Update article saved terms
    const updatedTerms = currentArticle.savedWordTerms.some((t) => t.toLowerCase() === cleanLower)
      ? currentArticle.savedWordTerms
      : [...currentArticle.savedWordTerms, termToSave];

    handleUpdateArticle({
      ...currentArticle,
      savedWordTerms: updatedTerms
    });

    // Confetti celebration
    try {
      confetti({
        particleCount: 25,
        spread: 40,
        origin: { y: 0.7 }
      });
    } catch {}

    showReaderToast(`✅ ${t('reader.toast_saved_word', { term: termToSave })}`);
    setInspectedWord(null);
  };

  // Remove a saved term badge from the current article's savedWordTerms
  const handleRemoveSavedWordTerm = (termToRemove: string) => {
    if (!currentArticle) return;
    const clean = termToRemove.trim().toLowerCase();
    handleUpdateArticle({
      ...currentArticle,
      savedWordTerms: currentArticle.savedWordTerms.filter((t) => t.trim().toLowerCase() !== clean)
    });
    showReaderToast(t('reader.toast_removed_mark', { term: termToRemove }));
  };

  // Analyze Sentence Grammar & Sentence Structure (Per Sentence or Segment)
  // Automatically caches in background so subsequent queries answer instantly with 0 AI quota consumed
  const handleAnalyzeSentence = async (sentence: string, forceRefresh = false) => {
    const clean = sentence.trim();
    if (!clean) return;
    const cleanKey = clean.toLowerCase();

    // 1. Check local background cache & article saved analyses first (saves AI quota!)
    if (!forceRefresh) {
      const articleCached = currentArticle?.sentenceAnalyses?.[cleanKey];
      const localCached = cachedSentenceMap[cleanKey] || storage.getLocalSentenceAnalyses(userUid)[cleanKey];
      const cached = articleCached || localCached;

      if (
        cached &&
        cached.translation &&
        cached.grammarBreakdown &&
        !cached.translation.includes('暫時無法連線至 AI') &&
        !cached.translation.includes('解析暫時無法完成') &&
        !cached.grammarBreakdown.includes('分析服務暫時繁忙')
      ) {
        setAnalyzedSentence({
          ...cached,
          sentence: clean,
          fromCache: true,
          isLoading: false
        });
        return;
      }
    }

    setAnalyzedSentence({
      sentence: clean,
      translation: t('reader.analysis_loading_trans'),
      grammarBreakdown: t('reader.analysis_loading_grammar'),
      vocabularyNotes: [],
      learningTip: '',
      isLoading: true,
      fromCache: false
    });

    try {
      const res = await fetchWithTimeout('/api/ai/analyze-sentence', {
        method: 'POST',
        timeoutMs: 40000,
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          sentence: clean,
          forceRefresh,
          apiKey: effectiveApiKey
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && !data?.error && !data?.isOfflineFallback && data?.translation && data?.grammarBreakdown) {
        const analysisData: SentenceAnalysisData = {
          sentence: clean,
          translation: data.translation,
          grammarBreakdown: data.grammarBreakdown,
          vocabularyNotes: data.vocabularyNotes || [],
          learningTip: data.learningTip || '',
          isLoading: false,
          fromCache: data.fromCache || false,
          cachedAt: Date.now()
        };

        setAnalyzedSentence(analysisData);

        // Save in background local storage cache
        storage.saveSentenceAnalysis(clean, analysisData, userUid);
        setCachedSentenceMap((prev) => ({ ...prev, [cleanKey]: analysisData }));

        // Also persist inside current article record
        if (currentArticle) {
          const updatedArticle: Article = {
            ...currentArticle,
            sentenceAnalyses: {
              ...(currentArticle.sentenceAnalyses || {}),
              [cleanKey]: analysisData
            }
          };
          handleUpdateArticle(updatedArticle);
        }
      } else {
        const errMsg = data?.error || data?.translation || t('reader.analysis_err_default');
        setAnalyzedSentence((prev) =>
          prev
            ? {
                ...prev,
                translation: errMsg,
                grammarBreakdown: t('reader.analysis_err_tip'),
                isLoading: false
              }
            : null
        );
      }
    } catch (err) {
      console.error('Analyze sentence error:', err);
      setAnalyzedSentence((prev) =>
        prev
          ? {
              ...prev,
              translation: t('reader.analysis_net_err'),
              grammarBreakdown: t('reader.analysis_net_tip'),
              isLoading: false
            }
          : null
      );
    }
  };

  // TTS Read Single Specific Sentence
  const handleSpeakSingleSentence = (sentenceText: string, sentenceKey: string) => {
    if (activeSpeechSentenceId === sentenceKey && isPlayingTTS) {
      ttsSessionRef.current += 1;
      tts.stop();
      setIsPlayingTTS(false);
      setActiveSpeechSentenceId(null);
      return;
    }

    const sessionId = ++ttsSessionRef.current;
    tts.stop();
    setIsPlayingTTS(true);
    setActiveSpeechParagraph(null);
    setActiveSpeechSentenceId(sentenceKey);

    tts.speak(sentenceText, {
      rate: readerSettingsRef.current.speechRate || 1.0,
      voiceURI: readerSettingsRef.current.voiceURI,
      onEnd: () => {
        if (ttsSessionRef.current !== sessionId) return;
        setIsPlayingTTS(false);
        setActiveSpeechSentenceId(null);
      },
      onCancel: () => {
        if (ttsSessionRef.current !== sessionId) return;
        setIsPlayingTTS(false);
        setActiveSpeechSentenceId(null);
      },
      onError: () => {
        if (ttsSessionRef.current !== sessionId) return;
        setIsPlayingTTS(false);
        setActiveSpeechSentenceId(null);
      }
    });
  };

  // TTS Read Starting from a Specific Paragraph
  const handleStartSpeechFrom = (startIndex: number) => {
    if (!currentArticle) return;
    const paragraphs = splitIntoParagraphs(currentArticle.content);
    if (startIndex >= paragraphs.length || startIndex < 0) return;

    const sessionId = ++ttsSessionRef.current;
    tts.stop();
    setIsPlayingTTS(true);
    setActiveSpeechSentenceId(null);
    let currentIdx = startIndex;

    const playNext = () => {
      if (ttsSessionRef.current !== sessionId) return;
      if (currentIdx >= paragraphs.length) {
        setIsPlayingTTS(false);
        setActiveSpeechParagraph(null);
        return;
      }

      setActiveSpeechParagraph(currentIdx);
      const text = paragraphs[currentIdx];

      tts.speak(text, {
        rate: readerSettingsRef.current.speechRate || 1.0,
        voiceURI: readerSettingsRef.current.voiceURI,
        onEnd: () => {
          if (ttsSessionRef.current !== sessionId) return;
          currentIdx++;
          playNext();
        },
        onCancel: () => {
          if (ttsSessionRef.current !== sessionId) return;
          setIsPlayingTTS(false);
          setActiveSpeechParagraph(null);
        },
        onError: () => {
          if (ttsSessionRef.current !== sessionId) return;
          setIsPlayingTTS(false);
          setActiveSpeechParagraph(null);
        }
      });
    };

    playNext();
  };

  // TTS Toggle Play / Pause Full Article
  const handleTogglePlayTTS = () => {
    if (isPlayingTTS) {
      ttsSessionRef.current += 1;
      tts.stop();
      setIsPlayingTTS(false);
      return;
    }
    const targetIdx = activeSpeechParagraph !== null ? activeSpeechParagraph : 0;
    handleStartSpeechFrom(targetIdx);
  };

  // TTS Stop
  const handleStopTTS = () => {
    ttsSessionRef.current += 1;
    tts.stop();
    setIsPlayingTTS(false);
    setActiveSpeechParagraph(null);
    setActiveSpeechSentenceId(null);
  };

  // TTS Previous Paragraph
  const handlePrevSpeechParagraph = () => {
    const currentIdx = activeSpeechParagraph ?? 0;
    const nextIdx = Math.max(0, currentIdx - 1);
    handleStartSpeechFrom(nextIdx);
  };

  // TTS Next Paragraph
  const handleNextSpeechParagraph = () => {
    if (!currentArticle) return;
    const paragraphs = splitIntoParagraphs(currentArticle.content);
    const currentIdx = activeSpeechParagraph ?? 0;
    const nextIdx = Math.min(paragraphs.length - 1, currentIdx + 1);
    handleStartSpeechFrom(nextIdx);
  };

  // Extract Keywords from Article
  const handleExtractKeywords = async (forceRefresh = false) => {
    if (!currentArticle) return;
    setIsVocabDrawerOpen(true);

    const existingVocab = currentArticle.keyVocabulary;
    const hasValidVocab =
      !forceRefresh &&
      Array.isArray(existingVocab) &&
      existingVocab.length > 0 &&
      existingVocab.every((k) => isValidChineseDefClient(k.def, k.term));

    if (hasValidVocab) {
      setExtractedKeywords(existingVocab);
      return;
    }

    setIsExtractingVocab(true);
    try {
      const res = await fetchWithTimeout('/api/ai/extract-vocabulary', {
        method: 'POST',
        timeoutMs: 40000,
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          text: currentArticle.content,
          apiKey: effectiveApiKey
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const list = (data.vocabulary || []).filter((k: ArticleKeyWord) =>
          Boolean(k?.term && (isValidChineseDefClient(k.def, k.term) || k.defEn))
        );
        setExtractedKeywords(list);
        handleUpdateArticle({
          ...currentArticle,
          keyVocabulary: list
        });
        showReaderToast(`✨ ${t('reader.toast_vocab_extracted', { count: list.length })}`);
      } else {
        showReaderToast(data?.error || t('reader.toast_vocab_fail'));
      }
    } catch (err) {
      console.error('Extract keywords error:', err);
      showReaderToast(t('reader.toast_net_err'));
    } finally {
      setIsExtractingVocab(false);
    }
  };

  // On-Demand AI Translation
  const handleTranslateArticle = async () => {
    if (!currentArticle) return;
    setIsTranslatingArticle(true);
    try {
      const res = await fetch('/api/ai/translate-article', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          content: currentArticle.content,
          apiKey: effectiveApiKey
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.translationZh) {
        handleUpdateArticle({
          ...currentArticle,
          translationZh: data.translationZh
        });
        updateSettings({ showBilingual: true });
        showReaderToast(`🌐 ${t('reader.toast_translated')}`);
      } else {
        showReaderToast(data?.error || t('reader.toast_translate_fail'));
      }
    } catch (e) {
      console.error('Translation error:', e);
      showReaderToast(t('reader.toast_translate_net_err'));
    } finally {
      setIsTranslatingArticle(false);
    }
  };

  // On-Demand AI Reading Quiz Generation
  const handleGenerateQuiz = async () => {
    if (!currentArticle) return;
    setIsGeneratingQuiz(true);
    try {
      const res = await fetchWithTimeout('/api/ai/generate-quiz', {
        method: 'POST',
        timeoutMs: 40000,
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          title: currentArticle.title,
          content: currentArticle.content,
          apiKey: effectiveApiKey
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.quiz) && data.quiz.length > 0) {
        handleUpdateArticle({
          ...currentArticle,
          quiz: data.quiz
        });
        setIsQuizOpen(true);
        setIsQuizSubmitted(false);
        setQuizAnswers({});
        showReaderToast(`📝 ${t('reader.toast_quiz_generated')}`);
      } else {
        showReaderToast(data?.error || t('reader.toast_quiz_fail'));
      }
    } catch (e) {
      console.error('Generate quiz error:', e);
      showReaderToast(t('reader.toast_quiz_net_err'));
    } finally {
      setIsGeneratingQuiz(false);
    }
  };

  // Batch Add Keywords to Word Library
  const handleBatchAddKeywords = (keywordsToBatch: ArticleKeyWord[]) => {
    if (!currentArticle || keywordsToBatch.length === 0) return;

    const validItems = keywordsToBatch.filter(
      (k) => isValidChineseDefClient(k.def, k.term) || (k.defEn && k.defEn.trim().length > 0)
    );

    if (validItems.length === 0) {
      showReaderToast(`⚠️ ${t('reader.toast_no_valid_vocab')}`);
      return;
    }

    const newWords: Partial<Word>[] = validItems.map((k) => {
      const safeDef = isValidChineseDefClient(k.def, k.term) ? k.def.trim() : k.defEn!.trim();
      return {
        term: k.term,
        pos: k.pos || 'n.',
        def: safeDef,
        defEn: k.defEn || '',
        ex: k.ex || `From article: ${currentArticle.title}`,
        category: selectedSaveCategory.trim() || undefined,
        level: 0,
        interval: 1,
        easeFactor: 2.5
      };
    });

    onAddWords(newWords);

    const existingLower = new Set(currentArticle.savedWordTerms.map((t) => t.trim().toLowerCase()));
    const updatedTerms = [...currentArticle.savedWordTerms];
    for (const k of validItems) {
      const low = k.term.trim().toLowerCase();
      if (!existingLower.has(low)) {
        existingLower.add(low);
        updatedTerms.push(k.term);
      }
    }

    handleUpdateArticle({
      ...currentArticle,
      savedWordTerms: updatedTerms
    });

    try {
      confetti({ particleCount: 35, spread: 60 });
    } catch {}

    const skippedCount = keywordsToBatch.length - validItems.length;
    showReaderToast(
      skippedCount > 0
        ? `✅ ${t('reader.toast_batch_saved_skip', { saved: validItems.length, skipped: skippedCount })}`
        : `✅ ${t('reader.toast_batch_saved', { saved: validItems.length })}`
    );
  };

  // AI Generate Article
  const handleGenerateArticle = async () => {
    setIsGeneratingArticle(true);
    try {
      // Pick up to 5 unmastered words from user library if requested
      const targetWords = useUnmasteredWords
        ? words.filter((w) => w.level === 0 || w.level === 1).slice(0, 5).map((w) => w.term)
        : [];

      const res = await fetch('/api/ai/generate-article', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(effectiveApiKey ? { 'x-gemini-api-key': effectiveApiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          topic: genTopic.trim() || 'Modern Science and Curiosity',
          level: genLevel,
          category: genCategory,
          targetWords,
          apiKey: effectiveApiKey
        })
      });

      if (res.ok) {
        const newArt: Article = await res.json();
        const updatedList = storage.saveArticle(newArt, userUid);
        setArticles(updatedList);
        onArticlesChange?.(updatedList);
        storage.saveCloudArticle(newArt, userUid).catch(console.error);
        setActiveArticleId(newArt.id);
        setIsGenerateModalOpen(false);
        setGenTopic('');
        showReaderToast(`📖 ${t('reader.toast_art_generated', { title: newArt.title })}`);
      } else {
        showReaderToast(t('reader.toast_art_gen_fail'));
      }
    } catch (err) {
      console.error('Generate article failed:', err);
      showReaderToast(t('reader.toast_net_err'));
    } finally {
      setIsGeneratingArticle(false);
    }
  };

  // AI Smart URL / Raw Text Article Import
  const handleAiImportArticle = async () => {
    const cleanUrl = importUrl.trim();
    const cleanRaw = importContent.trim();
    if ((!cleanUrl && !cleanRaw) || isImportingByAI) {
      if (!cleanUrl && !cleanRaw) {
        showReaderToast(t('reader.toast_import_need_url'));
      }
      return;
    }

    const currentSettings = storage.getLocalSettings(userUid);
    const apiKey = appSettings?.geminiApiKey || currentSettings?.geminiApiKey;

    setIsImportingByAI(true);
    try {
      const res = await fetch('/api/ai/import-article', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {})
        },
        body: JSON.stringify({
          uiLang: lang,
          url: cleanUrl || undefined,
          text: cleanRaw || undefined,
          level: importLevel,
          category: importCategory,
          apiKey
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.article) {
        throw new Error(data?.error || t('reader.toast_import_ai_fail'));
      }

      const art = data.article;
      if (art.title) setImportTitle(art.title);
      if (art.content) setImportContent(art.content);
      if (art.translationZh) setImportTranslation(art.translationZh);
      if (art.level && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(art.level)) {
        setImportLevel(art.level as CEFRLevel);
      }
      if (art.category && ['Tech', 'Science', 'Story', 'News', 'Business', 'Daily', 'Custom'].includes(art.category)) {
        setImportCategory(art.category as ArticleCategory);
      }
      setImportedArticleMeta({
        subtitle: art.subtitle,
        author: art.author,
        source: art.source || cleanUrl || undefined,
        summary: art.summary,
        keyVocabulary: Array.isArray(art.keyVocabulary) ? art.keyVocabulary : undefined,
        quiz: Array.isArray(art.quiz) ? art.quiz : undefined,
        grammarPoints: Array.isArray(art.grammarPoints) ? art.grammarPoints : undefined
      });
      showReaderToast(`✨ ${t('reader.toast_import_ai_done')}`);
    } catch (err: any) {
      showReaderToast(err?.message || t('reader.toast_import_ai_err'));
    } finally {
      setIsImportingByAI(false);
    }
  };

  // Custom Import Article
  const handleSaveImportArticle = () => {
    if (!importTitle.trim() || !importContent.trim()) {
      showReaderToast(t('reader.toast_import_need_title'));
      return;
    }

    const wordsCount = importContent.split(/\s+/).filter(Boolean).length;
    const readTime = Math.max(1, Math.round(wordsCount / 120));

    const prebuiltAnalyses: Record<string, SentenceAnalysisData> = {};
    if (Array.isArray(importedArticleMeta?.grammarPoints)) {
      importedArticleMeta.grammarPoints.forEach((gp) => {
        if (gp?.sentence && (gp.structure || gp.explanation)) {
          const cleanSent = gp.sentence.trim();
          const key = cleanSent.toLowerCase();
          prebuiltAnalyses[key] = {
            sentence: cleanSent,
            translation: gp.structure || gp.grammarType || t('reader.grammar_default_title'),
            grammarBreakdown: gp.explanation,
            vocabularyNotes: [],
            learningTip: gp.grammarType ? t('reader.grammar_type_tip', { type: gp.grammarType }) : '',
            isLoading: false,
            fromCache: true,
            cachedAt: Date.now()
          };
        }
      });
    }

    const newArt: Article = {
      id: `art-custom-${Date.now()}`,
      title: importTitle.trim(),
      subtitle: importedArticleMeta?.subtitle || undefined,
      author: importedArticleMeta?.author || undefined,
      source: importedArticleMeta?.source || (importUrl.trim() || undefined),
      summary: importedArticleMeta?.summary || undefined,
      level: importLevel,
      category: importCategory,
      content: importContent.trim(),
      translationZh: importTranslation.trim() || undefined,
      wordCount: wordsCount,
      readTimeMinutes: readTime,
      keyVocabulary: importedArticleMeta?.keyVocabulary,
      quiz: importedArticleMeta?.quiz,
      grammarPoints: importedArticleMeta?.grammarPoints,
      sentenceAnalyses: Object.keys(prebuiltAnalyses).length > 0 ? prebuiltAnalyses : undefined,
      savedWordTerms: [],
      isCustom: true
    };

    const updated = storage.saveArticle(newArt, userUid);
    setArticles(updated);
    onArticlesChange?.(updated);
    storage.saveCloudArticle(newArt, userUid).catch(console.error);
    setActiveArticleId(newArt.id);
    setIsImportModalOpen(false);
    setImportTitle('');
    setImportContent('');
    setImportTranslation('');
    setImportUrl('');
    setImportedArticleMeta(null);
  };

  // Filtered Articles Shelf
  const filteredArticles = useMemo(() => {
    return articles.filter((a) => {
      const matchSearch =
        searchQuery === '' ||
        a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (a.summary && a.summary.toLowerCase().includes(searchQuery.toLowerCase())) ||
        a.content.toLowerCase().includes(searchQuery.toLowerCase());

      const matchCategory =
        categoryFilter === 'All' ||
        (categoryFilter === 'Custom' ? a.isCustom : a.category === categoryFilter);

      const matchLevel = levelFilter === 'All' || a.level === levelFilter;

      return matchSearch && matchCategory && matchLevel;
    });
  }, [articles, searchQuery, categoryFilter, levelFilter]);

  // Split paragraph text into individual sentences (avoiding common abbreviations & decimals)
  const splitParagraphIntoSentences = (text: string): { id: number; text: string }[] => {
    if (!text || !text.trim()) return [];
    const DOT_TOKEN = '\u0000';
    let safeText = text
      .replace(/(\d)\.(\d)/g, `$1${DOT_TOKEN}$2`)
      .replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|Inc|Ltd|Fig|No|Vol|Dept|Est|Approx)\./gi, `$1${DOT_TOKEN}`)
      .replace(/\b(e\.g|i\.e|U\.S|U\.K|Ph\.D|a\.m|p\.m)\./gi, (m) => m.replace(/\./g, DOT_TOKEN));

    const sentenceRegex = /[^.!?]+[.!?]+["'”’)]?|[^.!?\n]+$/g;
    const matches = safeText.match(sentenceRegex);
    if (!matches || matches.length === 0) {
      return [{ id: 0, text: text.trim() }];
    }
    return matches
      .map((s, idx) => ({ id: idx, text: s.replaceAll(DOT_TOKEN, '.').trim() }))
      .filter((item) => item.text.length > 0);
  };

  // Tokenize paragraph into interactive word spans and sentences with inline audio & grammar breakdown menu
  const renderParagraph = (paragraphText: string, pIndex: number) => {
    const sentences = splitParagraphIntoSentences(paragraphText);

    // Feature toggles for clean reading interface
    const isCleanMode = !!readerSettings.cleanReadingMode;
    const showSentenceAudio = !isCleanMode && (readerSettings.showSentenceAudio ?? true);
    const showSentenceGrammar = !isCleanMode && (readerSettings.showSentenceGrammar ?? true);
    const showSavedWordsHighlight = !isCleanMode && (readerSettings.highlightSavedWords ?? true);
    const showMicroToolbar = showSentenceAudio || showSentenceGrammar;

    return (
      <div
        key={`p-${pIndex}`}
        className={`leading-relaxed tracking-normal transition-all duration-300 ${
          activeSpeechParagraph === pIndex
            ? 'bg-accent-soft p-3.5 rounded-2xl ring-2 ring-accent/40 -mx-3.5 shadow-sm'
            : ''
        }`}
      >
        {sentences.map((sent, sIndex) => {
          const sentenceKey = `${pIndex}-${sIndex}`;
          const isThisSentencePlaying = activeSpeechSentenceId === sentenceKey && isPlayingTTS;
          const tokens = sent.text.split(/(\s+|[.,!?;:"()—–“”/]+)/);
          const cleanSentKey = sent.text.trim().toLowerCase();
          const isSentenceAnalyzed = Boolean(
            currentArticle?.sentenceAnalyses?.[cleanSentKey] ||
            cachedSentenceMap[cleanSentKey]
          );

          return (
            <span
              key={`s-${sentenceKey}`}
              data-sentence={sent.text}
              className={`inline rounded-xl transition-all duration-200 py-0.5 px-1 mr-1.5 ${
                isThisSentencePlaying
                  ? 'bg-accent-soft ring-2 ring-accent/40 text-accent-text font-medium'
                  : 'hover:bg-surface-hover '
              }`}
            >
              {/* Sentence Word Tokens */}
              {tokens.map((token, tIndex) => {
                const isWord = /^[a-zA-Z0-9'’-]+$/.test(token);
                if (!isWord) {
                  return <span key={`t-${sentenceKey}-${tIndex}`}>{token}</span>;
                }

                const existingWord = findLibraryWord(token);
                const lemmaCandidates = extractLemmaCandidates(token);
                const isSavedInArticle = currentArticle?.savedWordTerms.some((t) =>
                  lemmaCandidates.includes(t.trim().toLowerCase())
                );

                // Determine visual styling
                let wordStyle =
                  'rounded px-0.5 transition-colors duration-150 inline select-text cursor-pointer hover:bg-accent-soft active:bg-accent-soft dark:active:bg-accent-soft ';

                if (isSavedInArticle && showSavedWordsHighlight) {
                  wordStyle +=
                    'bg-warn-soft text-amber-900 font-medium underline decoration-amber-400 decoration-2 underline-offset-2 hover:bg-warn-soft dark:hover:bg-amber-900/60';
                } else if (existingWord && showSavedWordsHighlight) {
                  if (existingWord.level >= 3) {
                    wordStyle +=
                      'text-success underline decoration-emerald-400/60 decoration-1 underline-offset-2';
                  } else if (existingWord.level === 2) {
                    wordStyle +=
                      'text-accent-text underline decoration-accent/60 decoration-1 underline-offset-2';
                  } else {
                    wordStyle +=
                      'text-success underline decoration-teal-400/60 decoration-1 underline-offset-2';
                  }
                }

                return (
                  <span
                    key={`w-${sentenceKey}-${tIndex}`}
                    onClick={(e) => {
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
                        return;
                      }
                      e.stopPropagation();
                      handleWordClick(token, sent.text);
                    }}
                    className={wordStyle}
                  >
                    {token}
                  </span>
                );
              })}

              {/* Per-Sentence Action Micro Toolbar (🔊 朗讀本句 & ✨ 拆解句型文法 - 支援獨立開關與純淨模式) */}
              {showMicroToolbar && (
                <span className="inline-flex items-center align-middle gap-0.5 ml-1 mr-1 px-1 py-0.5 rounded-lg bg-surface-hover border border-border-subtle shadow-xs select-none opacity-80 hover:opacity-100 transition-opacity">
                  {showSentenceAudio && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSpeakSingleSentence(sent.text, sentenceKey);
                      }}
                      className={`p-1 rounded-md transition ${
                        isThisSentencePlaying
                          ? 'bg-warn text-warn-contrast animate-pulse'
                          : 'text-ink-muted hover:text-accent-text hover:bg-accent-soft '
                      }`}
                      title={isThisSentencePlaying ? t('reader.tts_pause_sent') : t('reader.tts_play_sent')}
                    >
                      {isThisSentencePlaying ? (
                        <Pause className="w-2.5 h-2.5" />
                      ) : (
                        <Volume2 className="w-2.5 h-2.5" />
                      )}
                    </button>
                  )}
                  {showSentenceGrammar && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAnalyzeSentence(sent.text);
                      }}
                      className={`p-1 rounded-md transition ${
                        isSentenceAnalyzed
                          ? 'text-accent-text bg-accent-soft hover:bg-accent-soft font-bold ring-1 ring-accent/40 shadow-xs'
                          : 'text-accent-text hover:bg-accent-soft hover:text-accent-text'
                      }`}
                      title={
                        isSentenceAnalyzed
                          ? `⚡ ${t('reader.grammar_cached_tip')}`
                          : `✨ ${t('reader.grammar_ai_tip')}`
                      }
                    >
                      <Wand2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              )}
            </span>
          );
        })}
      </div>
    );
  };

  // Dialog refs & a11y hooks (#15) — declared above early return (Rules of Hooks)
  const wordInspectorDialogRef = useRef<HTMLDivElement>(null);
  const sentenceAnalysisDialogRef = useRef<HTMLDivElement>(null);
  const aiChatDrawerRef = useRef<HTMLDivElement>(null);
  const vocabDrawerRef = useRef<HTMLDivElement>(null);
  const quizModalRef = useRef<HTMLDivElement>(null);
  const flashcardModalRef = useRef<HTMLDivElement>(null);
  const importModalRef = useRef<HTMLDivElement>(null);
  const generateModalRef = useRef<HTMLDivElement>(null);

  useDialogA11y(Boolean(currentArticle && inspectedWord), () => setInspectedWord(null), wordInspectorDialogRef);
  useDialogA11y(Boolean(currentArticle && analyzedSentence), () => setAnalyzedSentence(null), sentenceAnalysisDialogRef);
  useDialogA11y(Boolean(currentArticle && isAIChatDrawerOpen), () => setIsAIChatDrawerOpen(false), aiChatDrawerRef);
  useDialogA11y(Boolean(currentArticle && isVocabDrawerOpen), () => setIsVocabDrawerOpen(false), vocabDrawerRef);
  useDialogA11y(Boolean(currentArticle && isQuizOpen && currentArticle.quiz), () => setIsQuizOpen(false), quizModalRef);
  useDialogA11y(
    Boolean(currentArticle && isFlashcardOpen && currentArticle.savedWordTerms.length > 0),
    () => setIsFlashcardOpen(false),
    flashcardModalRef
  );
  useDialogA11y(
    Boolean(!currentArticle && isImportModalOpen),
    () => {
      setIsImportModalOpen(false);
      setImportedArticleMeta(null);
    },
    importModalRef
  );
  useDialogA11y(Boolean(!currentArticle && isGenerateModalOpen), () => setIsGenerateModalOpen(false), generateModalRef);

  // ================= RENDER =================

  // 1. DETAIL / READING VIEW
  if (currentArticle) {
    const paragraphs = splitIntoParagraphs(currentArticle.content);
    const translationParagraphs = splitIntoParagraphs(currentArticle.translationZh || '');

    // Font styles based on settings
    const fontSizeClass =
      readerSettings.fontSize === 'sm'
        ? 'text-sm'
        : readerSettings.fontSize === 'base'
        ? 'text-base'
        : readerSettings.fontSize === 'lg'
        ? 'text-lg'
        : readerSettings.fontSize === 'xl'
        ? 'text-xl'
        : 'text-2xl';

    const fontFamilyClass =
      readerSettings.fontFamily === 'serif'
        ? 'font-serif'
        : readerSettings.fontFamily === 'mono'
        ? 'font-mono'
        : 'font-sans';

    const lineSpacingClass =
      readerSettings.lineSpacing === 'loose'
        ? 'space-y-8 leading-loose'
        : readerSettings.lineSpacing === 'relaxed'
        ? 'space-y-6 leading-relaxed'
        : 'space-y-4 leading-normal';

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-0 pb-24">
        {/* Floating Selection Tooltip (反白搜尋) */}
        {selectedText && selectionPosition && (
          <div
            ref={selectionTooltipRef}
            data-placement={selectionCoords?.placement ?? 'top'}
            style={{
              position: 'fixed',
              left: `${selectionCoords ? selectionCoords.left : Math.max(10, Math.min(window.innerWidth - 290, selectionPosition.left + selectionPosition.width / 2 - 140))}px`,
              top: `${selectionCoords ? selectionCoords.top : Math.max(16, selectionPosition.top - 50)}px`,
              boxShadow: 'var(--vm-shadow-menu)',
              visibility: selectionCoords ? 'visible' : 'hidden'
            }}
            className="z-[60] max-w-[calc(100vw-20px)] bg-surface-elevated text-ink px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs font-semibold animate-enter select-none border border-border-strong"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span className="max-w-[150px] sm:max-w-[220px] truncate font-medium">
              {t('reader.sel_lookup_label', { text: selectedText })}
            </span>
            <button
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                handleWordClick(selectedText, selectedSentenceContext || selectedText);
                setSelectedText(null);
              }}
              className="bg-accent hover:bg-accent-hover text-accent-contrast px-2.5 py-1 rounded-full text-xs font-bold transition shadow-sm hover:scale-105 active:scale-95 flex items-center gap-1 shrink-0"
            >
              <Search className="w-3 h-3" />
              <span>{t('reader.sel_lookup_btn')}</span>
            </button>
            {selectedText.trim().split(/\s+/).length >= 2 && (
              <button
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => {
                  handleAnalyzeSentence(selectedText);
                  setSelectedText(null);
                }}
                className="bg-accent hover:bg-accent-hover text-accent-contrast px-2.5 py-1 rounded-full text-xs font-bold transition shadow-sm hover:scale-105 active:scale-95 flex items-center gap-1 shrink-0"
                title={t('reader.sel_grammar_tip')}
              >
                <Wand2 className="w-3 h-3" />
                <span>{t('reader.sel_grammar_btn')}</span>
              </button>
            )}
            <button
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                const targetText = selectedText;
                setChatSelectedContext(targetText);
                setIsAIChatDrawerOpen(true);
                handleSendArticleChat(undefined, targetText);
                setSelectedText(null);
              }}
              className="bg-accent text-accent-contrast px-2.5 py-1 rounded-full text-xs font-bold transition shadow-sm hover:scale-105 active:scale-95 flex items-center gap-1 shrink-0"
              title={t('reader.sel_ask_tip')}
            >
              <Bot className="w-3 h-3" />
              <span>{t('reader.sel_ask_btn')}</span>
            </button>
            <button
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => setSelectedText(null)}
              className="text-ink-muted hover:text-ink px-1 py-0.5 text-xs font-bold cursor-pointer"
              title={t('common.close')}
            >
              ✕
            </button>
          </div>
        )}

        {/* Top Control Bar (Collapsible with Full Width Coverage) */}
        {isTopBarCollapsed ? (
          /* 1. COLLAPSED SLIM BAR */
          <div className="w-full py-2.5 mb-6 sm:mb-8 border-b border-border-subtle -mx-4 px-4 sm:-mx-6 sm:px-6 bg-surface-subtle transition-all duration-200">
            <div className="flex items-center justify-between gap-2.5 relative z-10">
              <button
                onClick={handleBackToShelf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface text-ink-secondary border border-border-subtle hover:bg-surface-hover text-xs font-bold transition shadow-sm"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{t('reader.back_shelf')}</span>
              </button>

              <div className="flex items-center gap-2">
                {/* Mini Player if TTS is playing */}
                {isPlayingTTS && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-warn text-warn-contrast text-xs font-bold shadow-sm animate-pulse">
                    <button onClick={handleTogglePlayTTS} title={t('reader.tts_pause_play')}>
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                    <span>
                      {activeSpeechParagraph !== null
                        ? t('reader.tts_para_progress', { cur: activeSpeechParagraph + 1, total: paragraphs.length })
                        : t('reader.tts_playing')}
                    </span>
                    <button onClick={handleStopTTS} className="ml-0.5 p-0.5" title={t('reader.tts_stop')}>
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                )}

                {/* Clean Mode Indicator */}
                {readerSettings.cleanReadingMode && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-success-soft text-success text-[11px] font-extrabold border border-[var(--vm-success-border)] ">
                    <EyeOff className="w-3 h-3" />
                    <span>{t('reader.clean_mode_badge')}</span>
                  </span>
                )}

                {/* AI Companion Quick Trigger */}
                <button
                  onClick={() => setIsAIChatDrawerOpen(true)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-accent text-accent-contrast text-xs font-extrabold shadow-sm transition"
                  title={t('reader.companion_tip')}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>{t('reader.companion_short')}</span>
                </button>

                {/* Expand Toolbar Button */}
                <button
                  onClick={() => setIsTopBarCollapsed(false)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-extrabold shadow-md transition group"
                  title={t('reader.expand_bar_tip')}
                >
                  <Sparkles className="w-3.5 h-3.5 group-hover:rotate-12 transition-transform" />
                  <span>{t('reader.expand_bar')}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* 2. EXPANDED FULL TOOLBAR */
          <div className="w-full py-2.5 mb-6 sm:mb-8 border-b border-border-subtle -mx-4 px-4 sm:-mx-6 sm:px-6 bg-surface-subtle transition-all duration-200">
            <div className="flex flex-wrap items-center justify-between gap-2.5 relative z-10">
              <button
                onClick={handleBackToShelf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface text-ink-secondary border border-border-subtle hover:bg-surface-hover text-xs font-bold transition shadow-sm"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{t('reader.back_shelf')}</span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Audio Read Aloud Suite */}
                <div className="flex items-center gap-1 bg-surface p-1 rounded-2xl border border-border-subtle shadow-sm">
                  <button
                    onClick={handlePrevSpeechParagraph}
                    disabled={activeSpeechParagraph === null || activeSpeechParagraph === 0}
                    className="p-1.5 rounded-xl text-ink-secondary hover:bg-surface-hover disabled:opacity-30 transition"
                    title={t('reader.tts_prev')}
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={handleTogglePlayTTS}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition shadow-sm ${
                      isPlayingTTS
                        ? 'bg-warn text-warn-contrast animate-pulse'
                        : 'bg-accent hover:bg-accent-hover text-accent-contrast '
                    }`}
                    title={isPlayingTTS ? t('reader.tts_pause') : t('reader.tts_play')}
                  >
                    {isPlayingTTS ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">
                      {isPlayingTTS
                        ? activeSpeechParagraph !== null
                          ? t('reader.tts_playing_progress', { cur: activeSpeechParagraph + 1, total: paragraphs.length })
                          : t('reader.tts_playing')
                        : t('reader.tts_play')}
                    </span>
                  </button>

                  {isPlayingTTS && (
                    <button
                      onClick={handleStopTTS}
                      className="p-1.5 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                      title={t('reader.tts_stop_full')}
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  )}

                  <button
                    onClick={handleNextSpeechParagraph}
                    disabled={activeSpeechParagraph === null || activeSpeechParagraph >= paragraphs.length - 1}
                    className="p-1.5 rounded-xl text-ink-secondary hover:bg-surface-hover disabled:opacity-30 transition"
                    title={t('reader.tts_next')}
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>

                  {/* Speed switch */}
                  <button
                    onClick={() => {
                      const currentR = readerSettings.speechRate || 1.0;
                      const nextRate =
                        currentR === 0.75 ? 1.0 : currentR === 1.0 ? 1.25 : currentR === 1.25 ? 1.5 : currentR === 1.5 ? 2.0 : 0.75;
                      updateSettings({ speechRate: nextRate });
                    }}
                    className="px-2 py-1 rounded-xl text-ink-secondary hover:bg-surface-hover text-xs font-mono font-bold transition"
                    title={t('reader.tts_speed_tip')}
                  >
                    {readerSettings.speechRate || 1.0}x
                  </button>
                </div>

                {/* Clean Reading Mode Quick Toggle */}
                <button
                  onClick={() => updateSettings({ cleanReadingMode: !readerSettings.cleanReadingMode })}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm ${
                    readerSettings.cleanReadingMode
                      ? 'bg-success-solid text-success-contrast ring-2 ring-emerald-400/40'
                      : 'bg-surface text-ink-secondary border border-border-subtle hover:bg-surface-hover '
                  }`}
                  title={
                    readerSettings.cleanReadingMode
                      ? t('reader.clean_mode_tip_on')
                      : t('reader.clean_mode_tip_off')
                  }
                >
                  {readerSettings.cleanReadingMode ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>{t('reader.clean_mode_on')}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-ink-muted " />
                      <span className="hidden sm:inline">{t('reader.clean_mode')}</span>
                    </>
                  )}
                </button>

                {/* Bilingual Toggle */}
                <button
                  onClick={() => {
                    if (!currentArticle.translationZh) {
                      handleTranslateArticle();
                    } else {
                      updateSettings({ showBilingual: !readerSettings.showBilingual });
                    }
                  }}
                  disabled={isTranslatingArticle}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm ${
                    readerSettings.showBilingual && currentArticle.translationZh
                      ? 'bg-accent text-accent-contrast'
                      : isTranslatingArticle
                      ? 'bg-accent-soft text-accent-text animate-pulse'
                      : 'bg-surface text-ink-secondary border border-border-subtle hover:bg-surface-hover '
                  }`}
                  title={t('reader.bilingual_tip')}
                >
                  {isTranslatingArticle ? (
                    <Sparkles className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Languages className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {isTranslatingArticle
                      ? t('reader.translating')
                      : readerSettings.showBilingual && currentArticle.translationZh
                      ? t('reader.bilingual_on')
                      : t('reader.bilingual_btn')}
                  </span>
                </button>

                {/* AI Reading Companion & Tutor Button */}
                <button
                  onClick={() => setIsAIChatDrawerOpen(true)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm ${
                    isAIChatDrawerOpen
                      ? 'bg-accent text-accent-contrast ring-2 ring-accent/40 '
                      : 'bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] hover:bg-accent-soft '
                  }`}
                  title={t('reader.companion_tip')}
                >
                  <Bot className="w-3.5 h-3.5 text-accent-text " />
                  <span>{t('reader.companion')}</span>
                </button>

                {/* Article Vocab / Saved Words */}
                <button
                  onClick={() => handleExtractKeywords(false)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface text-ink-secondary border border-border-subtle hover:bg-surface-hover text-xs font-bold transition shadow-sm relative"
                  title={t('reader.vocab_tip')}
                >
                  <Bookmark className="w-3.5 h-3.5 text-warn" />
                  <span>{t('reader.vocab_list')}</span>
                  {currentArticle.savedWordTerms.length > 0 && (
                    <span className="px-1.5 py-0.5 bg-warn text-warn-contrast rounded-full text-[10px] font-black">
                      {currentArticle.savedWordTerms.length}
                    </span>
                  )}
                </button>

                {/* Quiz Button (Runs quiz or AI generates one) */}
                <button
                  onClick={() => {
                    if (currentArticle.quiz && currentArticle.quiz.length > 0) {
                      setIsQuizOpen(true);
                      setIsQuizSubmitted(false);
                      setQuizAnswers({});
                    } else {
                      handleGenerateQuiz();
                    }
                  }}
                  disabled={isGeneratingQuiz}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-success-soft text-success border border-[var(--vm-success-border)] hover:bg-success-soft text-xs font-bold transition shadow-sm"
                  title={t('reader.quiz_tip')}
                >
                  {isGeneratingQuiz ? (
                    <Sparkles className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <HelpCircle className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {isGeneratingQuiz
                      ? t('reader.quiz_generating')
                      : currentArticle.quiz && currentArticle.quiz.length > 0
                      ? t('reader.quiz')
                      : t('reader.quiz_generate')}
                  </span>
                </button>

                {/* Settings Trigger */}
                <button
                  onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                  className={`p-2 rounded-xl border transition shadow-sm ${
                    isSettingsOpen
                      ? 'bg-accent-soft border-[var(--vm-border-strong)] text-accent-text '
                      : 'bg-surface text-ink-secondary border-border-subtle hover:bg-surface-hover '
                  }`}
                  title={t('reader.settings_tip')}
                >
                  <Settings2 className="w-4 h-4" />
                </button>

                {/* Collapse Toolbar Button */}
                <button
                  onClick={() => {
                    setIsTopBarCollapsed(true);
                    setIsSettingsOpen(false);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-surface-hover text-ink-muted hover:text-ink-secondary hover:bg-surface-hover text-xs font-bold transition shadow-sm"
                  title={t('reader.collapse_bar_tip')}
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('reader.collapse_bar')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Display & Voice Settings Floating Dropdown */}
        {isSettingsOpen && (
          <div
            className="mb-6 p-5 rounded-2xl bg-surface border border-border-subtle space-y-4 animate-enter"
            style={{ boxShadow: 'var(--vm-shadow-menu)' }}
          >
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-accent-text" />
                <h4 className="text-xs font-extrabold text-ink ">{t('reader.settings_title')}</h4>
              </div>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="text-xs font-bold text-ink-muted hover:text-ink-secondary "
              >
                {t('reader.collapse_x')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Font size */}
              <div>
                <label className="text-[11px] font-bold text-ink-muted block mb-1.5">{t('reader.font_size')}</label>
                <SegmentedControl
                  ariaLabel={t('reader.font_size')}
                  value={readerSettings.fontSize}
                  fullWidth
                  options={(['sm', 'base', 'lg', 'xl'] as const).map((s) => ({
                    value: s,
                    label: s.toUpperCase()
                  }))}
                  onChange={(s) => updateSettings({ fontSize: s })}
                />
              </div>

              {/* Font family */}
              <div>
                <label className="text-[11px] font-bold text-ink-muted block mb-1.5">{t('reader.font_family')}</label>
                <SegmentedControl
                  ariaLabel={t('reader.font_family')}
                  value={readerSettings.fontFamily === 'serif' ? 'serif' : 'sans'}
                  fullWidth
                  options={[
                    { value: 'sans', label: t('reader.font_sans') },
                    { value: 'serif', label: <span className="font-serif">{t('reader.font_serif')}</span> }
                  ]}
                  onChange={(fam) => updateSettings({ fontFamily: fam })}
                />
              </div>

              {/* Speech Rate */}
              <div>
                <label className="text-[11px] font-bold text-ink-muted block mb-1.5">{t('reader.speech_rate')}</label>
                <SegmentedControl
                  ariaLabel={t('reader.speech_rate')}
                  value={String(readerSettings.speechRate || 1.0)}
                  fullWidth
                  options={[0.75, 1.0, 1.25, 1.5].map((rate) => ({
                    value: String(rate),
                    label: <span className="font-mono">{rate}x</span>
                  }))}
                  onChange={(v) => updateSettings({ speechRate: parseFloat(v) })}
                />
              </div>

              {/* Highlight toggle */}
              <div>
                <label className="text-[11px] font-bold text-ink-muted block mb-1.5">{t('reader.highlight_saved')}</label>
                <button
                  onClick={() => updateSettings({ highlightSavedWords: !readerSettings.highlightSavedWords })}
                  className={`w-full py-1.5 rounded-lg text-xs font-bold transition ${
                    readerSettings.highlightSavedWords
                      ? 'bg-accent-soft text-accent-text '
                      : 'bg-surface-hover text-ink-muted '
                  }`}
                >
                  {readerSettings.highlightSavedWords ? t('reader.highlight_saved_on') : t('reader.highlight_saved_off')}
                </button>
              </div>
            </div>

            {/* Granular Display & Auxiliary Feature Toggles */}
            <div className="pt-3 border-t border-border-subtle space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-accent-text" />
                  <span className="text-[11px] font-extrabold text-ink-secondary ">
                    {t('reader.assist_title')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      updateSettings({
                        showSentenceAudio: true,
                        showSentenceGrammar: true,
                        highlightSavedWords: true,
                        showParagraphControls: true,
                        cleanReadingMode: false
                      })
                    }
                    className="text-[10px] text-accent-text font-bold hover:underline"
                  >
                    {t('reader.assist_all_on')}
                  </button>
                  <span className="text-border-strong ">|</span>
                  <button
                    onClick={() =>
                      updateSettings({
                        showSentenceAudio: false,
                        showSentenceGrammar: false,
                        highlightSavedWords: false,
                        showParagraphControls: false,
                        cleanReadingMode: true
                      })
                    }
                    className="text-[10px] text-ink-muted hover:text-ink-secondary font-bold"
                  >
                    {t('reader.assist_all_off')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {/* 1. Sentence Audio Toggle */}
                <button
                  onClick={() =>
                    updateSettings({
                      showSentenceAudio: !(readerSettings.showSentenceAudio ?? true)
                    })
                  }
                  className={`p-2.5 rounded-2xl border text-left transition flex items-center justify-between ${
                    (readerSettings.showSentenceAudio ?? true) && !readerSettings.cleanReadingMode
                      ? 'bg-accent-soft border-[var(--vm-border-strong)] text-accent-text '
                      : 'bg-surface-subtle border-border-subtle text-ink-muted opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-3.5 h-3.5 text-accent-text" />
                    <div>
                      <div className="text-xs font-bold">{t('reader.assist_sent_tts')}</div>
                      <div className="text-[10px] text-ink-muted">{t('reader.assist_sent_tts_sub')}</div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                      (readerSettings.showSentenceAudio ?? true) && !readerSettings.cleanReadingMode
                        ? 'bg-accent-soft text-accent-text '
                        : 'bg-surface-hover text-ink-muted'
                    }`}
                  >
                    {(readerSettings.showSentenceAudio ?? true) && !readerSettings.cleanReadingMode
                      ? t('reader.status_shown')
                      : t('reader.status_hidden')}
                  </span>
                </button>

                {/* 2. Sentence Grammar Toggle */}
                <button
                  onClick={() =>
                    updateSettings({
                      showSentenceGrammar: !(readerSettings.showSentenceGrammar ?? true)
                    })
                  }
                  className={`p-2.5 rounded-2xl border text-left transition flex items-center justify-between ${
                    (readerSettings.showSentenceGrammar ?? true) && !readerSettings.cleanReadingMode
                      ? 'bg-accent-soft border-[var(--vm-border-strong)] text-accent-text '
                      : 'bg-surface-subtle border-border-subtle text-ink-muted opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Wand2 className="w-3.5 h-3.5 text-accent-text" />
                    <div>
                      <div className="text-xs font-bold">{t('reader.assist_sent_grammar')}</div>
                      <div className="text-[10px] text-ink-muted">{t('reader.assist_sent_grammar_sub')}</div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                      (readerSettings.showSentenceGrammar ?? true) && !readerSettings.cleanReadingMode
                        ? 'bg-accent-soft text-accent-text '
                        : 'bg-surface-hover text-ink-muted'
                    }`}
                  >
                    {(readerSettings.showSentenceGrammar ?? true) && !readerSettings.cleanReadingMode
                      ? t('reader.status_shown')
                      : t('reader.status_hidden')}
                  </span>
                </button>

                {/* 3. Word Highlight Toggle */}
                <button
                  onClick={() =>
                    updateSettings({
                      highlightSavedWords: !(readerSettings.highlightSavedWords ?? true)
                    })
                  }
                  className={`p-2.5 rounded-2xl border text-left transition flex items-center justify-between ${
                    (readerSettings.highlightSavedWords ?? true) && !readerSettings.cleanReadingMode
                      ? 'bg-warn-soft border-[var(--vm-warn-border)] text-amber-900 '
                      : 'bg-surface-subtle border-border-subtle text-ink-muted opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <BookmarkCheck className="w-3.5 h-3.5 text-warn" />
                    <div>
                      <div className="text-xs font-bold">{t('reader.assist_highlight')}</div>
                      <div className="text-[10px] text-ink-muted">{t('reader.assist_highlight_sub')}</div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                      (readerSettings.highlightSavedWords ?? true) && !readerSettings.cleanReadingMode
                        ? 'bg-amber-200/80 text-warn '
                        : 'bg-surface-hover text-ink-muted'
                    }`}
                  >
                    {(readerSettings.highlightSavedWords ?? true) && !readerSettings.cleanReadingMode
                      ? t('reader.status_shown')
                      : t('reader.status_hidden')}
                  </span>
                </button>

                {/* 4. Paragraph Controls Toggle */}
                <button
                  onClick={() =>
                    updateSettings({
                      showParagraphControls: !(readerSettings.showParagraphControls ?? true)
                    })
                  }
                  className={`p-2.5 rounded-2xl border text-left transition flex items-center justify-between ${
                    (readerSettings.showParagraphControls ?? true) && !readerSettings.cleanReadingMode
                      ? 'bg-success-soft border-[var(--vm-success-border)] text-emerald-900 '
                      : 'bg-surface-subtle border-border-subtle text-ink-muted opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Play className="w-3.5 h-3.5 text-success" />
                    <div>
                      <div className="text-xs font-bold">{t('reader.assist_para_ctrl')}</div>
                      <div className="text-[10px] text-ink-muted">{t('reader.assist_para_ctrl_sub')}</div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                      (readerSettings.showParagraphControls ?? true) && !readerSettings.cleanReadingMode
                        ? 'bg-emerald-200/80 text-success '
                        : 'bg-surface-hover text-ink-muted'
                    }`}
                  >
                    {(readerSettings.showParagraphControls ?? true) && !readerSettings.cleanReadingMode
                      ? t('reader.status_shown')
                      : t('reader.status_hidden')}
                  </span>
                </button>
              </div>
            </div>

            {/* Voice Selection & Tip toggle row */}
            <div className="pt-3 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Voice Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-ink-muted flex items-center gap-1">
                    <Volume2 className="w-3 h-3 text-accent-text" />
                    <span>{t('reader.speech_voice')}</span>
                  </label>
                  <button
                    onClick={() => {
                      tts.speak("Hello! This is a test of your chosen reading voice.", {
                        voiceURI: readerSettings.voiceURI,
                        rate: readerSettings.speechRate || 1.0
                      });
                    }}
                    className="text-[10px] font-bold text-accent-text hover:underline flex items-center gap-1"
                  >
                    <Play className="w-2.5 h-2.5" />
                    <span>{t('reader.speech_test')}</span>
                  </button>
                </div>
                <div className="relative">
                  <select
                    value={readerSettings.voiceURI || ''}
                    onChange={(e) => updateSettings({ voiceURI: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-subtle text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-accent-soft appearance-none pr-8 cursor-pointer"
                  >
                    <option value="">{t('reader.speech_default_voice')}</option>
                    {availableVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                </div>
              </div>

              {/* Show/Hide Tip Toggle */}
              <div>
                <label className="text-[11px] font-bold text-ink-muted block mb-1.5">{t('reader.tip_guide_label')}</label>
                <button
                  onClick={() => updateSettings({ hideLookupTip: !readerSettings.hideLookupTip })}
                  className={`w-full py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
                    !readerSettings.hideLookupTip
                      ? 'bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] '
                      : 'bg-surface-hover text-ink-muted border border-transparent'
                  }`}
                >
                  <Sparkle className="w-3.5 h-3.5" />
                  <span>{!readerSettings.hideLookupTip ? t('reader.tip_guide_on') : t('reader.tip_guide_off')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Article Header Card */}
        <div className="mb-8 pt-2 sm:pt-4">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-accent-soft text-accent-text ">
              {currentArticle.level}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-hover text-ink-secondary ">
              {currentArticle.category}
            </span>
            <span className="flex items-center gap-1 text-xs text-ink-muted font-medium">
              <Clock className="w-3 h-3" />
              <span>{t('reader.read_time', { mins: currentArticle.readTimeMinutes, words: currentArticle.wordCount })}</span>
            </span>
            {currentArticle.savedWordTerms.length > 0 && (
              <span className="flex items-center gap-1 text-xs text-warn font-bold bg-warn-soft px-2 py-0.5 rounded-full">
                <BookmarkCheck className="w-3 h-3" />
                <span>{t('reader.saved_words_detail', { count: currentArticle.savedWordTerms.length })}</span>
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink mb-2 leading-tight">
            {currentArticle.title}
          </h1>

          {currentArticle.subtitle && (
            <p className="text-sm sm:text-base text-ink-muted font-medium mb-3">
              {currentArticle.subtitle}
            </p>
          )}

          {currentArticle.author && (
            <div className="text-xs text-ink-muted">
              {t('reader.meta_author_src', { author: currentArticle.author, source: currentArticle.source || t('reader.meta_default_src') })}
            </div>
          )}

          {currentArticle.summary && (
            <div className="mt-4 p-3.5 rounded-xl bg-surface-hover border border-border-subtle text-xs text-ink-secondary leading-relaxed">
              <span className="font-bold text-accent-text mr-1.5">💡 {t('reader.summary_label')}</span>
              {lang === 'en' && DEFAULT_ARTICLE_EN_META[currentArticle.id]?.summaryEn ? DEFAULT_ARTICLE_EN_META[currentArticle.id].summaryEn : currentArticle.summary}
            </div>
          )}
        </div>

        {/* Tip Box for Interactivity (Dismissible & saved in settings) */}
        {!readerSettings.hideLookupTip && (
          <div className="mb-6 p-3 rounded-2xl bg-accent-soft border border-[var(--vm-border-strong)] text-[11px] sm:text-xs text-accent-text flex items-center justify-between gap-3 animate-enter">
            <div className="flex items-center gap-2">
              <Sparkle className="w-4 h-4 text-accent-text shrink-0" />
              <span>
                💡 {t('reader.tip_banner')}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  handleUpdateArticle({
                    ...currentArticle,
                    isRead: !currentArticle.isRead,
                    lastReadTimestamp: Date.now()
                  });
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 ${
                  currentArticle.isRead
                    ? 'bg-success-solid text-success-contrast shadow-sm'
                    : 'bg-surface text-ink-secondary border border-border-subtle '
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{currentArticle.isRead ? t('reader.read_done') : t('reader.mark_read')}</span>
              </button>
              <button
                onClick={() => updateSettings({ hideLookupTip: true })}
                className="p-1 rounded-lg text-ink-muted hover:text-ink-secondary hover:bg-accent-soft transition text-[11px] font-bold"
                title={t('reader.tip_hide')}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Missing translation prompt when bilingual mode is toggled on */}
        {readerSettings.showBilingual && !currentArticle.translationZh && (
          <div className="mb-6 p-4 rounded-2xl bg-accent-soft border border-[var(--vm-border-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-enter">
            <div>
              <h4 className="text-xs font-bold text-accent-text flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent-text" />
                <span>{t('reader.no_zh_title')}</span>
              </h4>
              <p className="text-[11px] text-accent-text/80 mt-0.5">
                {t('reader.no_zh_desc')}
              </p>
            </div>
            <button
              onClick={handleTranslateArticle}
              disabled={isTranslatingArticle}
              className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast font-bold text-xs flex items-center gap-1.5 shadow-md shrink-0 transition"
            >
              {isTranslatingArticle ? (
                <Sparkles className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Languages className="w-3.5 h-3.5" />
              )}
              <span>{isTranslatingArticle ? t('reader.gen_zh_loading') : t('reader.gen_zh_btn')}</span>
            </button>
          </div>
        )}

        {/* Article Body Content */}
        <div
          ref={readerBodyRef}
          className={`${fontSizeClass} ${fontFamilyClass} ${lineSpacingClass} text-ink select-text`}
        >
          {paragraphs.map((para, idx) => {
            const zhPara = translationParagraphs[idx];
            const isLastPara = idx === paragraphs.length - 1;
            const remainingZh = isLastPara && translationParagraphs.length > paragraphs.length
              ? translationParagraphs.slice(paragraphs.length)
              : [];
            const isCurrentlyPlayingThisPara = isPlayingTTS && activeSpeechParagraph === idx;

            return (
              <div
                key={`section-${idx}`}
                className={`group relative transition-all duration-200 ${
                  isCurrentlyPlayingThisPara
                    ? 'p-4 rounded-2xl bg-accent-soft ring-2 ring-accent/40 -mx-4 shadow-sm'
                    : ''
                }`}
              >
                {/* Paragraph Content */}
                {renderParagraph(para, idx)}

                {/* Paragraph Controls (Play from here) */}
                {!readerSettings.cleanReadingMode && (readerSettings.showParagraphControls ?? true) && (
                  <div className="flex items-center gap-2 mt-2 opacity-80 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => {
                        if (isCurrentlyPlayingThisPara) {
                          handleTogglePlayTTS();
                        } else {
                          handleStartSpeechFrom(idx);
                        }
                      }}
                      className={`text-[11px] font-bold flex items-center gap-1 px-2.5 py-1 rounded-xl transition shadow-sm ${
                        isCurrentlyPlayingThisPara
                          ? 'bg-warn text-warn-contrast animate-pulse'
                          : 'bg-surface text-ink-secondary border border-border-subtle hover:bg-accent-soft hover:text-accent-text '
                      }`}
                      title={isCurrentlyPlayingThisPara ? t('reader.para_tts_pause_tip') : t('reader.para_tts_play_tip')}
                    >
                      {isCurrentlyPlayingThisPara ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3 text-accent-text" />
                      )}
                      <span>{isCurrentlyPlayingThisPara ? t('reader.para_tts_playing') : t('reader.para_tts_play')}</span>
                    </button>
                  </div>
                )}

                {/* Bilingual Chinese Translation if enabled */}
                {readerSettings.showBilingual && (zhPara || remainingZh.length > 0) && (
                  <div
                    data-bilingual-zh="true"
                    className="mt-2.5 p-3 rounded-xl bg-surface-hover border-l-2 border-[var(--vm-border-strong)] text-xs sm:text-sm text-ink-secondary leading-relaxed font-sans space-y-2"
                  >
                    {zhPara && <p>{zhPara}</p>}
                    {remainingZh.map((extraZh, eIdx) => (
                      <p key={`extra-zh-${eIdx}`}>{extraZh}</p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom Actions */}
        <div className="mt-12 pt-6 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => handleExtractKeywords(false)}
              className="px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast font-bold text-xs flex items-center gap-2 shadow-md transition"
            >
              <Bookmark className="w-4 h-4" />
              <span>{t('reader.footer_vocab_btn', { count: currentArticle.savedWordTerms.length })}</span>
            </button>

            {currentArticle.quiz && currentArticle.quiz.length > 0 && (
              <button
                onClick={() => {
                  setIsQuizOpen(true);
                  setIsQuizSubmitted(false);
                  setQuizAnswers({});
                }}
                className="px-4 py-2.5 rounded-xl bg-success-solid hover:opacity-90 text-success-contrast font-bold text-xs flex items-center gap-2 shadow-md transition"
              >
                <Award className="w-4 h-4" />
                <span>{t('reader.footer_quiz_btn')}</span>
              </button>
            )}
          </div>

          <button
            onClick={() => {
              handleStopTTS();
              setActiveArticleId(null);
            }}
            className="text-xs text-ink-muted hover:text-ink-secondary font-semibold"
          >
            {t('reader.footer_back')}
          </button>
        </div>

        {/* Word Inspector Modal / Floating Drawer */}
        {inspectedWord && (
          <div
            className="fixed inset-0 z-[60] vm-backdrop flex items-center justify-center p-4 animate-fadeIn"
            onClick={() => setInspectedWord(null)}
          >
            <div
              ref={wordInspectorDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t('reader.inspect_aria', { term: inspectedWord.term })}
              className="vm-modal-surface p-6 max-w-lg w-full animate-enter relative max-h-[90vh] overflow-y-auto focus:outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between mb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-2xl font-black text-ink tracking-tight">
                      {inspectedWord.term}
                    </h3>
                    <button
                      onClick={() =>
                        tts.speak(inspectedWord.term, {
                          rate: readerSettings.speechRate || 1.0,
                          voiceURI: readerSettings.voiceURI
                        })
                      }
                      className="p-1.5 rounded-full bg-accent-soft text-accent-text hover:bg-accent-soft transition"
                      title={t('reader.speak_word')}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                  {inspectedWord.phonetic && (
                    <span className="text-xs font-mono text-ink-muted">{inspectedWord.phonetic}</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-xs font-black bg-accent-soft text-accent-text ">
                    {inspectedWord.pos}
                  </span>
                  <button
                    onClick={() => setInspectedWord(null)}
                    className="p-1.5 rounded-full text-ink-muted hover:text-ink-secondary hover:bg-surface-hover "
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Definition Section */}
              <div className="mb-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-ink-muted">{t('reader.def_label')}</span>
                  <button
                    onClick={() => setIsEditingDef(!isEditingDef)}
                    className="text-[11px] text-accent-text font-semibold hover:underline"
                  >
                    {isEditingDef ? t('reader.edit_def_cancel') : t('reader.edit_def_start')}
                  </button>
                </div>

                {isEditingDef ? (
                  <input
                    type="text"
                    value={customDefEdit}
                    onChange={(e) => setCustomDefEdit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border-subtle text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-accent-soft"
                    placeholder={t('reader.edit_def_ph')}
                  />
                ) : (
                  <div className="text-base font-bold text-ink ">
                    {inspectedWord.isLoading ? (
                      <div className="py-2 space-y-2">
                        <span className="inline-flex items-center gap-1.5 text-xs text-accent-text font-semibold animate-pulse">
                          <Sparkles className="w-3.5 h-3.5 animate-spin" />
                          {t('reader.inspect_loading')}
                        </span>
                        <div className="h-4 bg-accent-soft rounded-lg animate-pulse w-3/4"></div>
                      </div>
                    ) : (inspectedWord as any).needsAILookup ? (
                      /* Manual AI lookup button — no auto query, save quota */
                      <div className="py-1 space-y-2">
                        <p className="text-sm text-ink-muted italic">{t('reader.inspect_unfetched')}</p>
                        <button
                          onClick={() => handleAILookupForCurrentWord()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-bold shadow transition active:scale-95"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {t('reader.inspect_fetch_btn')}
                        </button>
                      </div>
                    ) : (
                      <div>
                        {isValidChineseDefClient(inspectedWord.def, inspectedWord.term) ? (
                          <p className="text-base text-ink ">{inspectedWord.def}</p>
                        ) : (
                          <div className="space-y-1.5 py-1">
                            <p className="text-xs text-warn font-semibold flex items-center gap-1">
                              ⚠️ {t('reader.inspect_missing_def')}
                            </p>
                            <button
                              onClick={() => handleAILookupForCurrentWord()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent hover:bg-accent-hover text-accent-contrast text-[11px] font-bold shadow-xs transition active:scale-95"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{t('reader.inspect_retry_def')}</span>
                            </button>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              inspectedWord.existingWord || cachedWordMap[inspectedWord.term.toLowerCase()]
                                ? 'bg-success-soft text-success border-[var(--vm-success-border)] '
                                : 'bg-accent-soft text-accent-text border-[var(--vm-border-strong)] '
                            }`}
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            {inspectedWord.sourceLabel ||
                              (cachedWordMap[inspectedWord.term.toLowerCase()]
                                ? `⚡ ${t('reader.cached_no_quota')}`
                                : t('reader.src_ai_dict'))}
                          </span>
                          {inspectedWord.cambridgeBlocked && (
                            <span className="text-[10px] text-warn font-medium">
                              {t('reader.cambridge_blocked_note')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {inspectedWord.defEn && !inspectedWord.isLoading ? (
                  <p className="text-xs text-ink-muted mt-2 italic bg-surface-subtle p-2.5 rounded-xl border border-border-subtle leading-relaxed">
                    <span className="font-semibold text-ink-secondary not-italic mr-1.5">En:</span>
                    {inspectedWord.defEn}
                  </p>
                ) : !inspectedWord.isLoading && !inspectedWord.needsAILookup && (
                  <div className="mt-2 flex items-center justify-between bg-surface-subtle p-2 rounded-xl border border-border-subtle ">
                    <span className="text-[11px] text-ink-muted italic">{t('reader.no_def_en')}</span>
                    <button
                      onClick={() => handleAILookupForCurrentWord()}
                      className="text-[10px] text-accent-text font-bold hover:underline flex items-center gap-1"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      {t('reader.fill_def_en')}
                    </button>
                  </div>
                )}
              </div>

              {/* Concise Flashcard Example Sentence (Specially made for quick memorization and review) */}
              {(inspectedWord.example || isEditingEx || inspectedWord.isLoading) && (
                <div className="mb-4 p-3.5 rounded-2xl bg-warn-soft border border-[var(--vm-warn-border)] ">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-warn " />
                      <span className="text-[11px] font-extrabold text-warn ">
                        🌟 {t('reader.example_title')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {inspectedWord.example && (
                        <button
                          onClick={() =>
                            tts.speak(isEditingEx && customExEdit ? customExEdit : inspectedWord.example || '', {
                              rate: readerSettings.speechRate || 1.0,
                              voiceURI: readerSettings.voiceURI
                            })
                          }
                          className="p-1 rounded-md text-warn hover:bg-warn-soft dark:hover:bg-amber-900/50 transition"
                          title={t('reader.speak_ex')}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setIsEditingEx(!isEditingEx)}
                        className="text-[10px] text-warn font-bold hover:underline"
                      >
                        {isEditingEx ? t('reader.edit_done') : t('reader.edit_start')}
                      </button>
                    </div>
                  </div>

                  {inspectedWord.isLoading ? (
                    <div className="h-4 bg-amber-200/50 rounded-lg animate-pulse w-5/6 my-1"></div>
                  ) : isEditingEx ? (
                    <input
                      type="text"
                      value={customExEdit}
                      onChange={(e) => setCustomExEdit(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface border border-[var(--vm-warn-border)] text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-amber-500"
                      placeholder={t('reader.edit_ex_ph')}
                    />
                  ) : (
                    <div>
                      <p className="text-xs font-medium text-ink leading-relaxed italic">
                        "{inspectedWord.example || (inspectedWord.sentenceContext ? inspectedWord.sentenceContext : `Learning ${inspectedWord.term} in context improves language mastery.`)}"
                      </p>
                      {inspectedWord.exampleZh && (
                        <p className="text-[11px] text-ink-muted mt-1 font-sans">
                          {inspectedWord.exampleZh}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Re-query with AI button & AI companion quick link */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <button
                  onClick={() => {
                    const wordTerm = inspectedWord.term;
                    setChatSelectedContext(wordTerm);
                    setIsAIChatDrawerOpen(true);
                    handleSendArticleChat(t('reader.ask_ai_word_prompt', { title: currentArticle.title, term: wordTerm }));
                    setInspectedWord(null);
                  }}
                  className="text-[11px] text-accent-text font-bold hover:underline flex items-center gap-1"
                >
                  <Bot className="w-3 h-3" />
                  <span>{t('reader.ask_ai_word_btn')}</span>
                </button>

                {!inspectedWord.existingWord && !inspectedWord.isLoading && !(inspectedWord as any).needsAILookup && (
                  <button
                    onClick={handleAILookupForCurrentWord}
                    className="text-[11px] text-ink-muted hover:text-accent-text font-semibold hover:underline flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t('reader.requery_ai_btn')}</span>
                  </button>
                )}
              </div>

              {/* Collapsible Article Context Sentence */}
              {inspectedWord.sentenceContext && (
                <div className="mb-4">
                  <button
                    onClick={() => setShowOriginalContext(!showOriginalContext)}
                    className="text-[10px] font-bold text-ink-muted hover:text-ink-secondary flex items-center gap-1 mb-1"
                  >
                    <span>{showOriginalContext ? t('reader.hide_orig_ctx') : t('reader.show_orig_ctx')}</span>
                  </button>
                  {showOriginalContext && (
                    <div className="p-2.5 rounded-xl bg-surface-subtle border border-border-subtle animate-enter">
                      <p className="text-[11px] text-ink-muted leading-relaxed italic">
                        "{inspectedWord.sentenceContext}"
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Status and Action Buttons */}
              <div className="space-y-2">
                {inspectedWord.existingWord ? (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-success-soft border border-[var(--vm-success-border)] ">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-success" />
                      <span className="text-xs font-bold text-success ">
                        {t('reader.already_in_lib', { level: inspectedWord.existingWord.level })}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Category Selection before Saving */}
                    <div className="p-2.5 rounded-xl bg-surface-subtle border border-border-subtle ">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-bold text-ink-muted ">
                          {t('reader.cat_optional')}
                        </span>
                        {!isAddingCategoryInReader && (
                          <button
                            type="button"
                            onClick={() => setIsAddingCategoryInReader(true)}
                            className="text-[11px] font-bold text-accent-text hover:underline"
                          >
                            {t('reader.cat_add_btn')}
                          </button>
                        )}
                      </div>
                      {isAddingCategoryInReader ? (
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={newCategoryNameInReader}
                            onChange={(e) => setNewCategoryNameInReader(e.target.value)}
                            placeholder={t('reader.cat_add_ph')}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle text-xs focus:outline-none focus:ring-2 focus:ring-accent-soft"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleanCat = newCategoryNameInReader.trim();
                              if (cleanCat) {
                                onAddCategory?.(cleanCat);
                                setSelectedSaveCategory(cleanCat);
                              }
                              setNewCategoryNameInReader('');
                              setIsAddingCategoryInReader(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-accent text-accent-contrast text-xs font-bold"
                          >
                            {t('reader.cat_confirm')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNewCategoryNameInReader('');
                              setIsAddingCategoryInReader(false);
                            }}
                            className="px-2 py-1.5 rounded-lg bg-surface-hover text-ink-secondary text-xs font-semibold"
                          >
                            {t('reader.cat_cancel')}
                          </button>
                        </div>
                      ) : (
                        <select
                          value={selectedSaveCategory}
                          onChange={(e) => {
                            if (e.target.value === '__ADD_NEW__') {
                              setIsAddingCategoryInReader(true);
                            } else {
                              setSelectedSaveCategory(e.target.value);
                            }
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle text-xs font-semibold text-ink-secondary focus:outline-none focus:ring-2 focus:ring-accent-soft"
                        >
                          <option value="">{t('reader.cat_uncat_default')}</option>
                          {availableCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                          <option value="__ADD_NEW__">{t('reader.cat_add_option')}</option>
                        </select>
                      )}
                    </div>

                    <button
                      onClick={handleSaveInspectedWord}
                      disabled={
                        inspectedWord.isLoading ||
                        !isValidChineseDefClient(
                          isEditingDef ? customDefEdit : inspectedWord.def,
                          inspectedWord.term
                        )
                      }
                      className="w-full py-3 rounded-xl bg-accent text-accent-contrast font-extrabold text-sm shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {inspectedWord.isLoading
                          ? t('reader.save_btn_loading')
                          : isValidChineseDefClient(
                              isEditingDef ? customDefEdit : inspectedWord.def,
                              inspectedWord.term
                            )
                          ? t('reader.save_btn_ready')
                          : t('reader.save_btn_disabled')}
                      </span>
                    </button>
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => {
                      onOpenCambridge(inspectedWord.term);
                      setInspectedWord(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-surface-hover hover:bg-surface-hover text-ink-secondary text-xs font-bold transition flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-accent-text" />
                    <span>{t('reader.cambridge_btn')}</span>
                  </button>
                  <button
                    onClick={() => setInspectedWord(null)}
                    className="px-4 py-2 rounded-xl bg-surface-hover text-ink-muted hover:bg-surface-hover text-xs font-semibold"
                  >
                    {t('common.close')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AI Sentence Analysis Drawer */}
        {analyzedSentence && (
          <div
            className="fixed inset-0 z-[60] vm-backdrop flex items-center justify-center p-4 animate-fadeIn"
            onClick={() => setAnalyzedSentence(null)}
          >
            <div
              ref={sentenceAnalysisDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t('reader.grammar_title')}
              className="vm-modal-surface p-6 max-w-lg w-full animate-enter max-h-[85vh] overflow-y-auto focus:outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-accent-soft text-accent-text flex items-center justify-center">
                    <Wand2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-ink flex items-center gap-2">
                      <span>{t('reader.grammar_title')}</span>
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className="text-[10px] text-ink-muted ">{t('reader.grammar_sub')}</p>
                      {analyzedSentence.isLoading ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] animate-pulse">
                          <RotateCcw className="w-2.5 h-2.5 animate-spin" />
                          {t('reader.grammar_analyzing')}
                        </span>
                      ) : analyzedSentence.fromCache ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success-soft text-success border border-[var(--vm-success-border)] ">
                          ⚡ {t('reader.cached_no_quota')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] ">
                          <Check className="w-2.5 h-2.5" />
                          {t('reader.grammar_saved_cache')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {!analyzedSentence.isLoading && (
                    <button
                      type="button"
                      onClick={() => handleAnalyzeSentence(analyzedSentence.sentence, true)}
                      className="p-1.5 rounded-xl text-ink-muted hover:text-accent-text hover:bg-accent-soft transition flex items-center gap-1 text-[11px] font-medium"
                      title={t('reader.grammar_reanalyze_tip')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t('reader.grammar_reanalyze')}</span>
                    </button>
                  )}
                  <button
                    onClick={() => setAnalyzedSentence(null)}
                    className="p-1.5 rounded-full text-ink-muted hover:text-ink-secondary hover:bg-surface-hover "
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Original Sentence */}
              <div className="p-3.5 rounded-2xl bg-surface-subtle border border-border-subtle mb-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-ink-muted block">{t('reader.grammar_orig_label')}</span>
                  <button
                    type="button"
                    onClick={() => handleSpeakSingleSentence(analyzedSentence.sentence, 'sentence-modal')}
                    className="flex items-center gap-1 text-[11px] text-accent-text hover:underline font-semibold"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{t('reader.grammar_speak_sent')}</span>
                  </button>
                </div>
                <p className="text-sm font-serif font-medium text-ink leading-relaxed">
                  "{analyzedSentence.sentence}"
                </p>
              </div>

              {/* Content or Loading state */}
              {analyzedSentence.isLoading ? (
                <div className="py-8 flex flex-col items-center justify-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-accent-soft flex items-center justify-center text-accent-text animate-spin">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-semibold text-ink-secondary animate-pulse text-center">
                    {t('reader.analysis_loading_trans')}
                  </p>
                  <p className="text-[11px] text-ink-muted text-center">
                    {t('reader.grammar_cache_hint')}
                  </p>
                </div>
              ) : (
                <>
                  {/* Translation */}
                  <div className="mb-4">
                    <span className="text-[11px] font-bold text-accent-text block mb-1">
                      {t('reader.grammar_trans_label')}
                    </span>
                    <p className="text-sm font-semibold text-ink leading-relaxed">
                      {analyzedSentence.translation}
                    </p>
                  </div>

                  {/* Grammar Breakdown */}
                  <div className="mb-4">
                    <span className="text-[11px] font-bold text-accent-text block mb-1">
                      {t('reader.grammar_struct_label')}
                    </span>
                    <div className="p-3.5 rounded-2xl bg-accent-soft border border-[var(--vm-border-strong)] text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
                      {analyzedSentence.grammarBreakdown}
                    </div>
                  </div>

                  {/* Vocabulary Notes */}
                  {analyzedSentence.vocabularyNotes && analyzedSentence.vocabularyNotes.length > 0 && (
                    <div className="mb-4">
                      <span className="text-[11px] font-bold text-ink-muted block mb-1">{t('reader.grammar_vocab_label')}</span>
                      <div className="grid grid-cols-2 gap-2">
                        {analyzedSentence.vocabularyNotes.map((item, idx) => (
                          <div
                            key={idx}
                            onClick={() => handleWordClick(item.term, analyzedSentence.sentence)}
                            className="p-2 rounded-xl bg-surface-hover text-xs cursor-pointer hover:bg-accent-soft transition"
                          >
                            <span className="font-bold text-accent-text block">
                              {item.term}
                            </span>
                            <span className="text-[11px] text-ink-muted ">{item.meaning}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Learning Tip */}
                  {analyzedSentence.learningTip && (
                    <div className="p-3 rounded-xl bg-warn-soft border border-[var(--vm-warn-border)] text-xs text-warn mb-4">
                      <span className="font-bold mr-1">💡 {t('reader.grammar_tip_label')}</span>
                      {analyzedSentence.learningTip}
                    </div>
                  )}

                  {/* Cache info note */}
                  <div className="p-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-[11px] text-ink-muted flex items-center justify-between mb-4">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-accent-text shrink-0" />
                      <span>{t('reader.grammar_auto_cached')}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAnalyzeSentence(analyzedSentence.sentence, true)}
                      className="text-accent-text hover:text-accent-text font-semibold underline flex items-center gap-1 ml-2 shrink-0"
                      title={t('reader.grammar_reask_tip')}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t('reader.grammar_reask')}</span>
                    </button>
                  </div>
                </>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAnalyzedSentence(null)}
                  className="w-full py-2.5 rounded-xl bg-surface-hover text-ink-secondary text-xs font-bold hover:bg-surface-hover transition"
                >
                  {t('reader.grammar_close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* AI Reading Companion & Tutor Drawer (AI 閱讀伴讀導師) */}
        {isAIChatDrawerOpen && (
          <div
            className="fixed inset-0 z-[60] vm-backdrop flex justify-end animate-fadeIn"
            onClick={() => setIsAIChatDrawerOpen(false)}
          >
            <div
              ref={aiChatDrawerRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t('reader.companion')}
              className="vm-modal-surface vm-drawer-right w-full max-w-lg h-full shadow-xl p-5 sm:p-6 flex flex-col animate-slideLeft focus:outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3.5 border-b border-border-subtle ">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-success-soft text-success border border-[var(--vm-success-border)] flex items-center justify-center">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-black text-ink text-base">
                        {t('reader.companion')}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-accent-soft text-accent-text ">
                        {t('reader.comp_level_badge', { level: currentArticle.level })}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted truncate max-w-[240px] sm:max-w-[300px]">
                      {t('reader.comp_subtitle', { title: currentArticle.title })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setArticleChatMessages([
                        {
                          id: `init-${Date.now()}`,
                          role: 'model',
                          content: t('reader.companion_welcome_short', { title: currentArticle.title }),
                          timestamp: Date.now()
                        }
                      ]);
                      setChatSelectedContext(null);
                    }}
                    className="p-1.5 rounded-xl text-ink-muted hover:text-ink-secondary hover:bg-surface-hover transition"
                    title={t('reader.comp_reset_tip')}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setIsAIChatDrawerOpen(false)}
                    className="p-1.5 rounded-xl text-ink-muted hover:text-ink-secondary hover:bg-surface-hover transition"
                    title={t('reader.comp_close_tip')}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Chat Messages Body */}
              <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
                {/* Starter Prompts */}
                {articleChatMessages.length <= 1 && (
                  <div className="space-y-2 mb-3">
                    <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                      ✨ {t('reader.comp_quick_title')}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        { label: `📖 ${t('reader.comp_q1_label')}`, prompt: t('reader.comp_q1_prompt') },
                        { label: `🔍 ${t('reader.comp_q2_label')}`, prompt: t('reader.comp_q2_prompt') },
                        { label: `💡 ${t('reader.comp_q3_label')}`, prompt: t('reader.comp_q3_prompt') },
                        { label: `❓ ${t('reader.comp_q4_label')}`, prompt: t('reader.comp_q4_prompt') }
                      ].map((item, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleSendArticleChat(item.prompt)}
                          disabled={isChatSending}
                          className="p-2.5 text-left rounded-2xl bg-accent-soft border border-[var(--vm-border-strong)] hover:bg-accent-soft text-xs font-semibold text-accent-text transition flex items-center justify-between group disabled:opacity-50"
                        >
                          <span>{item.label}</span>
                          <span className="text-accent-text group-hover:translate-x-0.5 transition-transform text-xs">→</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Messages List */}
                {articleChatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    {/* User context badge if asked about selected text */}
                    {msg.highlightedSentence && msg.role === 'user' && (
                      <div className="mb-1 text-[11px] font-medium text-accent-text bg-accent-soft px-2.5 py-1 rounded-xl border border-[var(--vm-border-strong)] max-w-[85%] truncate">
                        📌 {t('reader.comp_quote_label', { text: msg.highlightedSentence })}
                      </div>
                    )}

                    <div
                      className={`max-w-[92%] sm:max-w-[88%] p-3.5 sm:p-4 rounded-2xl text-xs sm:text-sm leading-relaxed shadow-sm ${
                        msg.role === 'user'
                          ? 'bg-accent text-accent-contrast rounded-br-none'
                          : 'bg-surface-hover text-ink rounded-bl-none border border-border-subtle '
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <div className="whitespace-pre-wrap font-sans">{msg.content}</div>
                      ) : (
                        <MarkdownRenderer content={msg.content} isUser={false} />
                      )}

                      {/* Suggested Words Card inside AI response */}
                      {msg.suggestedWords && msg.suggestedWords.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-border-subtle space-y-2">
                          <span className="text-[11px] font-extrabold text-accent-text block">
                            💡 {t('reader.comp_rec_label')}
                          </span>
                          <div className="space-y-1.5">
                            {msg.suggestedWords.map((sw, swIdx) => {
                              const isExactInLib = words.some(
                                (w) =>
                                  w.term.toLowerCase() === (sw.term || '').toLowerCase() &&
                                  w.def.toLowerCase() === (sw.def || '').toLowerCase()
                              );
                              const hasOtherMeanings = words.some(
                                (w) => w.term.toLowerCase() === (sw.term || '').toLowerCase()
                              );
                              return (
                                <div
                                  key={swIdx}
                                  className="p-2.5 rounded-xl bg-surface border border-border-subtle flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-bold text-xs text-ink ">
                                        {sw.term}
                                      </span>
                                      <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-surface-subtle text-ink-secondary">
                                        {sw.pos}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-ink-muted mt-0.5">
                                      {sw.def}
                                    </p>
                                  </div>

                                  <button
                                    onClick={() => {
                                      if (isExactInLib) return;
                                      onAddWords([
                                        {
                                          term: sw.term,
                                          pos: sw.pos,
                                          def: sw.def,
                                          defEn: sw.defEn || '',
                                          ex: sw.ex || `From article: ${currentArticle.title}`,
                                          level: 0,
                                          interval: 1,
                                          easeFactor: 2.5
                                        }
                                      ]);
                                      if (!currentArticle.savedWordTerms.includes(sw.term!)) {
                                        handleUpdateArticle({
                                          ...currentArticle,
                                          savedWordTerms: [...currentArticle.savedWordTerms, sw.term!]
                                        });
                                      }
                                      try {
                                        confetti({ particleCount: 20, spread: 35 });
                                      } catch {}
                                    }}
                                    disabled={isExactInLib}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition shrink-0 ${
                                      isExactInLib
                                        ? 'bg-surface-hover text-ink-muted'
                                        : hasOtherMeanings
                                        ? 'bg-warn hover:bg-amber-700 text-warn-contrast shadow-xs'
                                        : 'bg-accent hover:bg-accent-hover text-accent-contrast shadow-xs'
                                    }`}
                                  >
                                    {isExactInLib ? t('reader.comp_in_lib') : hasOtherMeanings ? t('reader.comp_add_sense') : t('reader.comp_add_word')}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Message Actions */}
                    {msg.role === 'model' && (
                      <div className="flex items-center gap-2 mt-1 px-1">
                        {msg.id.startsWith('err-') ? (
                          <button
                            onClick={() => {
                              const lastUserMsg = [...articleChatMessages].reverse().find((m) => m.role === 'user');
                              if (lastUserMsg) {
                                handleSendArticleChat(lastUserMsg.content, lastUserMsg.highlightedSentence, true);
                              }
                            }}
                            className="text-[10px] text-danger hover:text-danger dark:hover:text-danger flex items-center gap-1 font-semibold bg-danger-soft px-2 py-0.5 rounded-lg border border-[var(--vm-danger-border)] transition active:scale-95"
                            title={t('reader.comp_retry_tip')}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{t('reader.comp_retry_btn')}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() =>
                                tts.speak(msg.content, {
                                  lang: 'zh-TW',
                                  rate: readerSettings.speechRate || 1.0
                                })
                              }
                              className="text-[10px] text-ink-muted hover:text-accent-text flex items-center gap-0.5"
                              title={t('reader.comp_speak_tip')}
                            >
                              <Volume2 className="w-3 h-3" />
                              <span>{t('reader.comp_speak')}</span>
                            </button>
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(msg.content);
                                showReaderToast(`📋 ${t('reader.toast_copied')}`);
                              }}
                              className="text-[10px] text-ink-muted hover:text-accent-text flex items-center gap-0.5"
                              title={t('reader.comp_copy_tip')}
                            >
                              <Copy className="w-3 h-3" />
                              <span>{t('reader.comp_copy')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {/* Sending Loader */}
                {isChatSending && (
                  <AILoadingStatus
                    compact
                    label={t('reader.comp_loading')}
                    onCancel={() => {
                      chatAbortRef.current?.abort();
                      chatAbortRef.current = null;
                      setIsChatSending(false);
                    }}
                  />
                )}
                <div ref={chatMessagesEndRef} />
              </div>

              {/* Bottom Context Pill & Input Form */}
              <div className="pt-2 border-t border-border-subtle space-y-2">
                {chatSelectedContext && (
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-accent-soft border border-[var(--vm-border-strong)] text-xs text-accent-text ">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-bold text-[11px] shrink-0">📌 {t('reader.comp_ref_label')}</span>
                      <span className="truncate italic font-serif">"{chatSelectedContext}"</span>
                    </div>
                    <button
                      onClick={() => setChatSelectedContext(null)}
                      className="text-ink-muted hover:text-ink-secondary ml-2"
                      title={t('reader.comp_clear_ref')}
                    >
                      ✕
                    </button>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendArticleChat();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInputText}
                    onChange={(e) => setChatInputText(e.target.value)}
                    placeholder={
                      chatSelectedContext
                        ? t('reader.comp_input_ctx_ph')
                        : t('reader.comp_input_ph')
                    }
                    disabled={isChatSending}
                    className="flex-1 px-4 py-2.5 rounded-2xl bg-surface-hover text-xs sm:text-sm font-medium text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent-soft border border-transparent focus:border-accent transition"
                  />
                  <button
                    type="submit"
                    disabled={isChatSending || (!chatInputText.trim() && !chatSelectedContext)}
                    className="p-2.5 rounded-2xl bg-accent text-accent-contrast shadow-md transition disabled:opacity-40 disabled:cursor-not-allowed"
                    title={t('reader.comp_send_tip')}
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Vocabulary Drawer */}
        {isVocabDrawerOpen && (
          <div
            className="fixed inset-0 z-[60] vm-backdrop flex justify-end animate-fadeIn"
            onClick={() => setIsVocabDrawerOpen(false)}
          >
            <div
              ref={vocabDrawerRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t('reader.vocab_drawer_title')}
              className="vm-modal-surface vm-drawer-right w-full max-w-md h-full shadow-xl p-6 flex flex-col animate-slideLeft focus:outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-4 border-b border-border-subtle mb-4">
                <div className="flex items-center gap-2">
                  <Bookmark className="w-5 h-5 text-warn" />
                  <div>
                    <h3 className="font-black text-ink text-base">
                      {t('reader.vocab_drawer_title')}
                    </h3>
                    <p className="text-[10px] text-ink-muted ">
                      {t('reader.vocab_drawer_sub', { count: currentArticle.savedWordTerms.length })}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsVocabDrawerOpen(false)}
                  className="p-1.5 rounded-full text-ink-muted hover:text-ink-secondary "
                >
                  ✕
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {/* 1. Saved Words Section */}
                <div>
                  <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">
                    ⭐️ {t('reader.vocab_saved_section', { count: currentArticle.savedWordTerms.length })}
                  </h4>

                  {currentArticle.savedWordTerms.length === 0 ? (
                    <div className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle text-center text-xs text-ink-muted">
                      {t('reader.vocab_saved_empty')}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        onClick={() => {
                          setIsFlashcardOpen(true);
                          setFlashcardIndex(0);
                          setIsFlashcardFlipped(false);
                        }}
                        className="w-full py-2.5 rounded-xl bg-warn text-warn-contrast font-extrabold text-xs flex items-center justify-center gap-2 shadow-md transition mb-2"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>🃏 {t('reader.vocab_flashcard_cta', { count: currentArticle.savedWordTerms.length })}</span>
                      </button>

                      {currentArticle.savedWordTerms.map((term) => {
                        const low = term.toLowerCase();
                        const wordObj = wordLookupMap.get(low);
                        const cachedObj = cachedWordMap[low];
                        const kvObj =
                          extractedKeywords.find((k) => k.term.toLowerCase() === low) ||
                          currentArticle.keyVocabulary?.find((k) => k.term.toLowerCase() === low);
                        const displayPos = wordObj?.pos || cachedObj?.pos || kvObj?.pos;
                        const displayDef =
                          wordObj?.def ||
                          (isValidChineseDefClient(cachedObj?.def, term) ? cachedObj?.def : '') ||
                          (isValidChineseDefClient(kvObj?.def, term) ? kvObj?.def : '') ||
                          cachedObj?.defEn ||
                          kvObj?.defEn ||
                          t('reader.vocab_click_hint');
                        return (
                          <div
                            key={term}
                            className="p-3 rounded-2xl bg-warn-soft border border-[var(--vm-warn-border)] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-sm text-ink truncate">
                                  {term}
                                </span>
                                {displayPos && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-200/80 text-warn shrink-0">
                                    {displayPos}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-ink-secondary mt-0.5 line-clamp-2">
                                {displayDef}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => tts.speak(term, { rate: readerSettings.speechRate || 1.0, voiceURI: readerSettings.voiceURI })}
                                className="p-2 rounded-xl bg-warn-soft text-warn hover:scale-105 transition"
                                title={t('reader.speak_word')}
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleRemoveSavedWordTerm(term)}
                                className="p-2 rounded-xl bg-surface-hover text-ink-muted hover:text-danger transition"
                                title={t('reader.vocab_remove_mark')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Key Vocabulary / AI Extracted Keywords */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                      ✨ {t('reader.vocab_kw_section')}
                    </h4>
                    <div className="flex items-center gap-2.5">
                      {extractedKeywords.length > 0 && (
                        <>
                          <button
                            onClick={() => handleExtractKeywords(true)}
                            disabled={isExtractingVocab}
                            className="text-[11px] font-bold text-ink-muted hover:text-accent-text flex items-center gap-1 disabled:opacity-50"
                            title={t('reader.vocab_reextract_tip')}
                          >
                            <RotateCcw className={`w-3 h-3 ${isExtractingVocab ? 'animate-spin' : ''}`} />
                            <span>{t('reader.vocab_reextract')}</span>
                          </button>
                          <button
                            onClick={() => handleBatchAddKeywords(extractedKeywords)}
                            className="text-[11px] font-bold text-accent-text hover:underline flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{t('reader.vocab_add_all')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isExtractingVocab ? (
                    <div className="p-6 text-center text-xs text-accent-text font-semibold animate-pulse">
                      <Sparkles className="w-5 h-5 animate-spin mx-auto mb-2" />
                      {t('reader.vocab_extracting')}
                    </div>
                  ) : extractedKeywords.length === 0 ? (
                    <button
                      onClick={() => handleExtractKeywords(false)}
                      className="w-full py-3 rounded-2xl border-2 border-dashed border-border-strong text-xs font-bold text-ink-muted hover:border-accent hover:text-accent-text transition flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-4 h-4 text-accent-text" />
                      <span>{t('reader.vocab_extract_btn')}</span>
                    </button>
                  ) : (
                    <div className="space-y-2">
                      {extractedKeywords.map((kw, kIdx) => {
                        const isAlreadySaved = words.some(
                          (w) =>
                            w.term.toLowerCase() === kw.term.toLowerCase() &&
                            w.def.toLowerCase() === (kw.def || '').toLowerCase()
                        );

                        return (
                          <div
                            key={kIdx}
                            className="p-3 rounded-2xl bg-surface-subtle border border-border-subtle flex items-center justify-between"
                          >
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-extrabold text-sm text-ink ">
                                  {kw.term}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-surface-hover text-ink-secondary ">
                                  {kw.pos}
                                </span>
                                {kw.level && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-accent-soft text-accent-text ">
                                    {kw.level}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-ink-secondary mt-0.5">
                                {isValidChineseDefClient(kw.def, kw.term) ? (
                                  kw.def
                                ) : (
                                  <span className="text-warn font-medium text-[11px]">
                                    ⚠️ {t('reader.vocab_missing_def')}
                                  </span>
                                )}
                              </p>
                              {kw.defEn && (
                                <p className="text-[11px] text-ink-muted italic">{kw.defEn}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => tts.speak(kw.term, { rate: 1.0 })}
                                className="p-2 rounded-xl bg-surface-hover text-ink-secondary hover:scale-105"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              {isAlreadySaved ? (
                                <span className="p-2 text-success" title={t('reader.vocab_saved_tip')}>
                                  <Check className="w-4 h-4" />
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleBatchAddKeywords([kw])}
                                  className="p-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast transition"
                                  title={t('reader.vocab_save_tip')}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-border-subtle ">
                <button
                  onClick={() => setIsVocabDrawerOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-surface-hover text-ink-secondary font-bold text-xs"
                >
                  {t('reader.vocab_close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quiz Modal */}
        {isQuizOpen && currentArticle.quiz && (
          <div
            className="fixed inset-0 z-[60] vm-backdrop-strong flex items-center justify-center p-4 animate-fadeIn"
            onClick={() => setIsQuizOpen(false)}
          >
            <div
              ref={quizModalRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={t('reader.quiz_title')}
              className="vm-modal-surface p-6 max-w-lg w-full animate-enter max-h-[90vh] overflow-y-auto focus:outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-success-soft text-success flex items-center justify-center">
                    <Award className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-ink text-base">
                      {t('reader.quiz_title')}
                    </h3>
                    <p className="text-[10px] text-ink-muted ">{t('reader.quiz_count', { count: currentArticle.quiz.length })}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleGenerateQuiz}
                    disabled={isGeneratingQuiz}
                    className="px-2.5 py-1 rounded-lg bg-accent-soft hover:bg-accent-soft text-accent-text text-[11px] font-bold flex items-center gap-1 transition disabled:opacity-50"
                    title={t('reader.quiz_regen_tip')}
                  >
                    <RotateCcw className={`w-3 h-3 ${isGeneratingQuiz ? 'animate-spin' : ''}`} />
                    <span>{isGeneratingQuiz ? t('reader.quiz_regen_loading') : t('reader.quiz_regen_btn')}</span>
                  </button>
                  <button
                    onClick={() => setIsQuizOpen(false)}
                    className="p-1.5 rounded-full text-ink-muted hover:text-ink-secondary "
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="space-y-6 mb-6">
                {currentArticle.quiz.map((q, qIdx) => {
                  const userAnswer = quizAnswers[qIdx];
                  const isAnswered = userAnswer !== undefined;
                  const isCorrect = isAnswered && userAnswer === q.correctAnswerIndex;

                  return (
                    <div
                      key={qIdx}
                      className="p-4 rounded-2xl bg-surface-subtle border border-border-subtle "
                    >
                      <h4 className="text-sm font-bold text-ink mb-3">
                        {qIdx + 1}. {q.question}
                      </h4>

                      <div className="space-y-2">
                        {q.options.map((opt, optIdx) => {
                          let optStyle =
                            'p-3 rounded-xl border text-xs font-semibold text-left transition w-full flex items-center justify-between ';

                          if (isQuizSubmitted) {
                            if (optIdx === q.correctAnswerIndex) {
                              optStyle +=
                                'bg-success-soft border-emerald-500 text-success ';
                            } else if (userAnswer === optIdx) {
                              optStyle +=
                                'bg-red-50 dark:bg-red-950/50 border-red-500 text-red-800 dark:text-red-200';
                            } else {
                              optStyle +=
                                'bg-surface border-border-subtle text-ink-muted';
                            }
                          } else {
                            if (userAnswer === optIdx) {
                              optStyle +=
                                'bg-accent-soft border-accent text-accent-text ';
                            } else {
                              optStyle +=
                                'bg-surface border-border-subtle text-ink-secondary hover:bg-surface-hover ';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              disabled={isQuizSubmitted}
                              onClick={() =>
                                setQuizAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                              }
                              className={optStyle}
                            >
                              <span className="flex items-start gap-2 text-left">
                                <span className="font-mono font-bold shrink-0 opacity-80">
                                  {String.fromCharCode(65 + optIdx)}.
                                </span>
                                <span>{opt}</span>
                              </span>
                              {isQuizSubmitted && optIdx === q.correctAnswerIndex && (
                                <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                              )}
                              {isQuizSubmitted &&
                                userAnswer === optIdx &&
                                optIdx !== q.correctAnswerIndex && (
                                  <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                                )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Explanation */}
                      {isQuizSubmitted && (
                        <div
                          className={`mt-3 p-3 rounded-xl text-xs ${
                            isCorrect
                              ? 'bg-success-soft text-success '
                              : 'bg-warn-soft text-warn '
                          }`}
                        >
                          <span className="font-bold mr-1">
                            {isCorrect ? `✅ ${t('reader.quiz_correct')}` : `❌ ${t('reader.quiz_wrong')}`}
                            {t('reader.quiz_ans_explain', { ans: String.fromCharCode(65 + q.correctAnswerIndex) })}
                          </span>
                          {lang === 'en' && DEFAULT_ARTICLE_EN_META[currentArticle.id]?.quizExplanationsEn?.[qIdx] ? DEFAULT_ARTICLE_EN_META[currentArticle.id].quizExplanationsEn[qIdx] : q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quiz Submit Button */}
              {!isQuizSubmitted ? (
                <button
                  onClick={() => {
                    setIsQuizSubmitted(true);
                    // Check score
                    let correct = 0;
                    currentArticle.quiz?.forEach((q, idx) => {
                      if (quizAnswers[idx] === q.correctAnswerIndex) correct++;
                    });
                    if (correct === currentArticle.quiz?.length) {
                      try {
                        confetti({ particleCount: 50, spread: 70 });
                      } catch {}
                    }
                  }}
                  disabled={Object.keys(quizAnswers).length < (currentArticle.quiz?.length || 0)}
                  className="w-full py-3 rounded-xl bg-success-solid hover:opacity-90 text-success-contrast font-extrabold text-sm transition disabled:opacity-50"
                >
                  {t('reader.quiz_submit')}
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setIsQuizSubmitted(false);
                      setQuizAnswers({});
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-surface-hover text-ink-secondary font-bold text-xs hover:bg-surface-hover"
                  >
                    {t('reader.quiz_retry')}
                  </button>
                  <button
                    onClick={() => setIsQuizOpen(false)}
                    className="flex-1 py-2.5 rounded-xl bg-accent text-accent-contrast font-bold text-xs hover:bg-accent-hover"
                  >
                    {t('reader.quiz_done')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Flashcards Review Modal for Saved Words */}
        {isFlashcardOpen && currentArticle.savedWordTerms.length > 0 && (() => {
          const safeIndex = Math.min(flashcardIndex, currentArticle.savedWordTerms.length - 1);
          const currentTerm = currentArticle.savedWordTerms[safeIndex];
          const lowTerm = (currentTerm || '').toLowerCase();
          const libWord = wordLookupMap.get(lowTerm);
          const cachedWord = cachedWordMap[lowTerm];
          const kvWord =
            extractedKeywords.find((k) => k.term.toLowerCase() === lowTerm) ||
            currentArticle.keyVocabulary?.find((k) => k.term.toLowerCase() === lowTerm);
          const flashPos = libWord?.pos || cachedWord?.pos || kvWord?.pos;
          const flashDef =
            libWord?.def ||
            (isValidChineseDefClient(cachedWord?.def, currentTerm) ? cachedWord?.def : '') ||
            (isValidChineseDefClient(kvWord?.def, currentTerm) ? kvWord?.def : '') ||
            t('reader.fc_missing');
          const flashDefEn = libWord?.defEn || cachedWord?.defEn || kvWord?.defEn;
          const flashEx = libWord?.ex || cachedWord?.ex || kvWord?.ex;

          return (
            <div
              className="fixed inset-0 z-[60] vm-backdrop-strong flex items-center justify-center p-4 animate-fadeIn"
              onClick={() => setIsFlashcardOpen(false)}
            >
              <div
                ref={flashcardModalRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={t('reader.fc_title')}
                className="vm-modal-surface p-6 max-w-md w-full animate-enter flex flex-col justify-between min-h-[380px] focus:outline-none"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-border-subtle ">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-warn" />
                    <span className="font-extrabold text-sm text-ink ">
                      {t('reader.fc_title')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-ink-muted">
                      {safeIndex + 1} / {currentArticle.savedWordTerms.length}
                    </span>
                    <button
                      type="button"
                      aria-label={t('common.close')}
                      onClick={() => setIsFlashcardOpen(false)}
                      className="vm-hit-44 p-1 rounded-full text-ink-muted hover:text-ink-secondary cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Flip Card Area (3D double-faced with Grid overlay) */}
                <div className="flex-1 my-4 perspective-1000 flex flex-col">
                  <div
                    onClick={() => setIsFlashcardFlipped(!isFlashcardFlipped)}
                    className={`flex-1 vm-flip-grid vm-flip-inner cursor-pointer select-none ${
                      isFlashcardFlipped ? 'is-flipped' : ''
                    }`}
                  >
                    {/* Front side */}
                    <div
                      aria-hidden={isFlashcardFlipped}
                      inert={isFlashcardFlipped || undefined}
                      className="vm-flip-face vm-flip-face-front p-6 rounded-2xl bg-surface-subtle border-2 border-dashed border-[var(--vm-warn-border)] flex flex-col items-center justify-center text-center space-y-3 min-h-[210px]"
                    >
                      <div className="flex items-center justify-center gap-2">
                        <h3 className="font-serif text-3xl font-semibold text-ink tracking-tight">
                          {currentTerm}
                        </h3>
                        <button
                          type="button"
                          aria-label={t('study.play_audio')}
                          onClick={(e) => {
                            e.stopPropagation();
                            tts.speak(currentTerm, { rate: readerSettings.speechRate || 1.0, voiceURI: readerSettings.voiceURI });
                          }}
                          className="vm-hit-44 p-2 rounded-full bg-warn-soft text-warn hover:scale-110 transition cursor-pointer"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      {flashPos && (
                        <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-black bg-amber-200/80 text-warn ">
                          {flashPos}
                        </span>
                      )}
                      <p className="text-xs text-ink-muted pt-3">
                        👉 {t('reader.fc_tap_hint')}
                      </p>
                    </div>

                    {/* Back side */}
                    <div
                      aria-hidden={!isFlashcardFlipped}
                      inert={!isFlashcardFlipped || undefined}
                      className="vm-flip-face vm-flip-face-back rotate-y-180 p-6 rounded-2xl bg-surface-subtle border-2 border-dashed border-[var(--vm-warn-border)] flex flex-col items-center justify-center text-center space-y-3 min-h-[210px]"
                    >
                      <div className="flex items-center justify-center gap-2">
                        <span className="font-serif text-lg font-medium text-ink-muted">{currentTerm}</span>
                        <button
                          type="button"
                          aria-label={t('study.play_audio')}
                          onClick={(e) => {
                            e.stopPropagation();
                            tts.speak(currentTerm, { rate: readerSettings.speechRate || 1.0, voiceURI: readerSettings.voiceURI });
                          }}
                          className="vm-hit-44 p-1.5 rounded-full bg-warn-soft text-warn cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <h4 className="text-xl font-bold text-ink">
                        {flashDef}
                      </h4>
                      {flashDefEn && (
                        <p className="text-xs text-ink-muted italic">
                          {flashDefEn}
                        </p>
                      )}
                      {flashEx && (
                        <div className="p-2.5 rounded-xl bg-surface border border-border-subtle text-xs text-ink-secondary italic text-left">
                          "{flashEx}"
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Navigation Buttons */}
                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    disabled={safeIndex === 0}
                    onClick={() => {
                      setFlashcardIndex((prev) => Math.max(0, prev - 1));
                      setIsFlashcardFlipped(false);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-surface-hover text-ink-secondary text-xs font-bold disabled:opacity-30 transition"
                  >
                    {t('reader.fc_prev')}
                  </button>
                  <button
                    onClick={() => setIsFlashcardFlipped(!isFlashcardFlipped)}
                    className="px-4 py-2.5 rounded-xl bg-warn-soft text-warn text-xs font-bold"
                  >
                    {isFlashcardFlipped ? t('reader.fc_flip_back') : t('reader.fc_flip')}
                  </button>
                  <button
                    disabled={safeIndex === currentArticle.savedWordTerms.length - 1}
                    onClick={() => {
                      setFlashcardIndex((prev) =>
                        Math.min(currentArticle.savedWordTerms.length - 1, prev + 1)
                      );
                      setIsFlashcardFlipped(false);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-bold disabled:opacity-30 transition shadow-sm"
                  >
                    {t('reader.fc_next')}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
        {/* Floating Quick Action Pill when collapsed (centered so it never overlaps FloatingAIAssistant) */}
        {isTopBarCollapsed && (
          <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 animate-enter">
            {isPlayingTTS && (
              <div
                className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-warn text-warn-contrast text-xs font-bold"
                style={{ boxShadow: 'var(--vm-shadow-menu)' }}
              >
                <button onClick={handleTogglePlayTTS} title={t('reader.tts_pause_play')}>
                  <Pause className="w-3.5 h-3.5" />
                </button>
                <span>{t('reader.tts_playing')}</span>
                <button onClick={handleStopTTS} className="ml-1 p-0.5" title={t('reader.tts_stop')}>
                  <Square className="w-3 h-3 fill-current" />
                </button>
              </div>
            )}
            <button
              onClick={() => {
                setIsTopBarCollapsed(false);
              }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-accent-contrast text-xs font-extrabold shadow-xl transition hover:scale-105 active:scale-95"
              title={t('reader.expand_bar_tip')}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('reader.expand_bar')}</span>
            </button>
          </div>
        )}

        {/* Reader In-app Toast (also visible during reading mode) */}
        {readerToast && (
          <div
            className="fixed top-5 left-1/2 -translate-x-1/2 z-[80] bg-surface-elevated border border-border-strong text-ink px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-2 animate-enter pointer-events-none"
            style={{ boxShadow: 'var(--vm-shadow-menu)' }}
          >
            <span>{readerToast}</span>
          </div>
        )}
      </div>
    );
  }

  // ================= 2. SHELF / ARTICLES LIST VIEW =================
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24">
      {/* Top Banner */}
      <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-start gap-1.5 flex-wrap">
                <h1 className="relative inline-block font-serif text-2xl sm:text-3xl font-medium text-ink tracking-[-0.015em]">
                  <span>{t('reader.shelf_title')}</span>
                  <BrushUnderline className="absolute left-0 -bottom-1.5 w-full h-3" />
                </h1>
                <BotanicalSprig
                  variant="small"
                  className="w-9 h-7 sm:w-10 sm:h-8 -mt-0.5 shrink-0 opacity-90"
                />
              </div>
              <p className="text-xs sm:text-sm text-ink-muted font-medium mt-1.5">
                {t('reader.shelf_subtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-surface text-ink-secondary border border-border-subtle hover:bg-surface-hover text-xs font-bold flex items-center gap-1.5 transition shadow-sm"
          >
            <FileText className="w-3.5 h-3.5 text-accent-text" />
            <span>{t('reader.import_article')}</span>
          </button>

          <button
            onClick={() => setIsGenerateModalOpen(true)}
            className="vm-btn-primary px-3.5 py-2 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('reader.generate_article')}</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="mb-6 space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('reader.search_ph')}
            className="w-full vm-input pl-10 pr-4 py-2.5 text-xs sm:text-sm"
          />
        </div>

        {/* Handwritten Shelf Note & Daily Doodle */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5 min-w-0 text-ink-secondary">
            <span className="font-hand text-[17px] sm:text-[19px] leading-tight truncate">
              {t('reader.shelf_note')}
            </span>
            <CurvedArrow className="w-6 h-3.5 shrink-0 opacity-75" />
          </div>
          <DailyMarginalia
            id={dailyDecor.doodleId}
            className="w-9 h-8 sm:w-11 sm:h-9 shrink-0 opacity-85"
          />
        </div>

        {/* Categories Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {['All', 'Science', 'Tech', 'Story', 'News', 'Daily', 'Business', 'Custom'].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                categoryFilter === cat
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'bg-surface-hover text-ink-secondary hover:bg-surface-hover'
              }`}
            >
              {cat === 'All'
                ? t('reader.cat_all')
                : cat === 'Science'
                ? t('reader.cat_science')
                : cat === 'Tech'
                ? t('reader.cat_tech')
                : cat === 'Story'
                ? t('reader.cat_story')
                : cat === 'News'
                ? t('reader.cat_news')
                : cat === 'Daily'
                ? t('reader.cat_daily')
                : cat === 'Business'
                ? t('reader.cat_business')
                : t('reader.cat_custom')}
            </button>
          ))}

          <span className="w-px h-5 bg-surface-active shrink-0 mx-1"></span>

          {/* CEFR Level filter */}
          {['All', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => (
            <button
              key={lvl}
              onClick={() => setLevelFilter(lvl)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                levelFilter === lvl
                  ? 'bg-accent text-accent-contrast'
                  : 'bg-surface-hover text-ink-muted hover:bg-surface-hover'
              }`}
            >
              {lvl === 'All' ? t('reader.level_all') : lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Continue Reading Washi-Tape Bookmark Strip (A6) */}
      {lastReadArticle && (
        <div className="mb-6 vm-journal-card relative px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <WashiTape
            variant={dailyDecor.altWashiVariant}
            className={`absolute -top-2.5 left-8 w-20 h-5 ${dailyDecor.altWashiRotateClass} z-10`}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-[11px] font-semibold tracking-wider uppercase text-ink-muted">
              {t('reader.resume_eyebrow')}
            </div>
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="font-serif text-base font-medium text-ink truncate max-w-full">
                {lastReadArticle.title}
              </span>
              <span className="text-xs text-ink-muted shrink-0">
                {lastReadArticle.level} · {t('reader.read_time_short', { mins: lastReadArticle.readTimeMinutes })}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openArticleWithTimestamp(lastReadArticle.id)}
            className="vm-btn-primary min-h-[44px] sm:min-h-[36px] px-4 text-xs whitespace-nowrap shrink-0"
          >
            <span>{t('reader.resume_cta')}</span>
          </button>
        </div>
      )}

      {/* Articles Grid */}
      {articles.length === 0 ? (
        <div className="relative text-center pt-14 pb-12 px-6 vm-quote-card space-y-4 overflow-visible">
          <WashiTape
            variant={dailyDecor.washiVariant}
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 ${dailyDecor.washiRotateClass} z-10`}
          />
          <DailyMarginalia
            id={dailyDecor.doodleId}
            className="w-16 h-14 mx-auto"
          />
          <div className="space-y-1">
            <h3 className="font-serif text-xl font-medium text-ink">
              {t('reader.empty_shelf_title')}
            </h3>
            <p className="text-xs sm:text-sm text-ink-muted max-w-md mx-auto">
              {t('reader.empty_shelf_desc')}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            {onRestoreDefaultArticles && (
              <button
                type="button"
                onClick={onRestoreDefaultArticles}
                className="vm-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('reader.restore_samples')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="vm-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 text-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{t('reader.import_article')}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsGenerateModalOpen(true)}
              className="vm-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('reader.generate_article')}</span>
            </button>
          </div>
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="relative text-center pt-14 pb-12 vm-quote-card px-8 overflow-visible">
          <WashiTape
            variant={dailyDecor.washiVariant}
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-5 ${dailyDecor.washiRotateClass} z-10`}
          />
          <DailyMarginalia
            id={dailyDecor.doodleId}
            className="w-16 h-14 mx-auto mb-2"
          />
          <h3 className="font-serif text-lg font-medium text-ink mb-1">
            {t('reader.empty_filter_title')}
          </h3>
          <p className="text-xs text-ink-muted mb-4">{t('reader.empty_filter_desc')}</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('All');
              setLevelFilter('All');
            }}
            className="vm-btn-primary px-4 py-2 text-xs"
          >
            {t('reader.reset_filters')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
          {filteredArticles.map((art, idx) => {
            const enMeta = DEFAULT_ARTICLE_EN_META[art.id];
            const cardSummary =
              lang === 'en' && enMeta?.summaryEn
                ? enMeta.summaryEn
                : art.summary || art.content.slice(0, 140) + '...';
            return (
            <div
              key={art.id}
              onClick={() => openArticleWithTimestamp(art.id)}
              className="group relative vm-journal-card vm-card-interactive p-5 cursor-pointer flex flex-col justify-between overflow-visible"
            >
              {idx === 0 && (
                <WashiTape
                  variant={dailyDecor.washiVariant}
                  className={`absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 h-5 ${dailyDecor.washiRotateClass} z-10`}
                />
              )}
              {idx === 2 && (
                <WashiTape
                  variant={dailyDecor.altWashiVariant}
                  className={`absolute -top-2.5 left-8 w-16 h-4 ${dailyDecor.altWashiRotateClass} z-10`}
                />
              )}
              <div>
                {/* Meta Header */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-accent-soft text-accent-text">
                      {art.level}
                    </span>
                    <span className="text-[11px] font-medium text-ink-muted">{art.category}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {art.isRead && (
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-success bg-success-soft px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{t('reader.read_done')}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const executeDelete = () => {
                          if (onDeleteArticle) {
                            onDeleteArticle(art.id);
                          } else {
                            const updated = storage.deleteArticle(art.id, userUid);
                            setArticles(updated);
                            storage.deleteCloudArticle(art.id, userUid).catch(console.error);
                            showReaderToast(t('reader.toast_deleted', { title: art.title }));
                          }
                        };
                        const confirmMessage = t('reader.delete_confirm', { title: art.title });
                        if (onRequestConfirm) {
                          onRequestConfirm({
                            title: t('reader.delete_title'),
                            message: confirmMessage,
                            type: 'danger',
                            confirmText: t('reader.delete_btn'),
                            onConfirm: executeDelete
                          });
                        } else if (window.confirm(confirmMessage)) {
                          executeDelete();
                        }
                      }}
                      className="min-w-[44px] min-h-[44px] sm:min-w-[30px] sm:min-h-[30px] -mr-2 sm:mr-0 flex items-center justify-center rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 transition cursor-pointer"
                      aria-label={t('reader.delete_aria', { title: art.title })}
                      title={t('reader.delete_tooltip')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Title */}
                <h3 className="font-serif text-lg font-medium text-ink group-hover:text-accent-text transition-colors line-clamp-2 mb-1.5 leading-snug">
                  {art.title}
                </h3>

                {/* Subtitle / Summary */}
                <p className="text-xs text-ink-muted line-clamp-3 mb-4 leading-relaxed">
                  {cardSummary}
                </p>
              </div>

              {/* Card Footer */}
              <div className="pt-3 border-t border-border-subtle flex items-center justify-between text-xs text-ink-muted font-medium">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t('reader.read_time', { mins: art.readTimeMinutes, words: art.wordCount })}</span>
                </span>

                {art.savedWordTerms.length > 0 ? (
                  <span className="flex items-center gap-1 text-warn font-semibold bg-warn-soft px-2 py-0.5 rounded-full text-[11px]">
                    <BookmarkCheck className="w-3 h-3" />
                    <span>{t('reader.saved_words_badge', { count: art.savedWordTerms.length })}</span>
                  </span>
                ) : (
                  <span className="text-accent-text font-semibold group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5">
                    {t('reader.enter_reading')}
                  </span>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Import Custom Article Modal */}
      {isImportModalOpen && (
        <div
          className="fixed inset-0 z-[60] vm-backdrop-strong flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => {
            setIsImportModalOpen(false);
            setImportedArticleMeta(null);
          }}
        >
          <div
            ref={importModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('reader.import_modal_title')}
            className="vm-modal-surface p-6 max-w-xl w-full animate-enter max-h-[90vh] overflow-y-auto focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-accent-soft text-accent-text flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-ink text-base">
                  {t('reader.import_modal_title')}
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportedArticleMeta(null);
                }}
                className="p-1.5 rounded-full text-ink-muted hover:text-ink-secondary"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              {/* AI Smart URL / Raw Text Importer */}
              <div className="p-3.5 rounded-2xl bg-surface-subtle border border-[var(--vm-border-strong)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-accent-text flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-accent-text " />
                    🌐 {t('reader.import_ai_label')}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder={t('reader.import_url_ph')}
                    className="flex-1 px-3 py-2 rounded-xl bg-surface border border-[var(--vm-border-strong)] text-xs focus:outline-none focus:ring-2 focus:ring-accent-soft"
                  />
                  <button
                    type="button"
                    onClick={handleAiImportArticle}
                    disabled={isImportingByAI}
                    className="px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-accent-contrast font-bold text-xs shadow-sm transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Wand2 className={`w-3.5 h-3.5 ${isImportingByAI ? 'animate-spin' : ''}`} />
                    <span>{isImportingByAI ? t('reader.import_ai_loading') : t('reader.import_ai_btn')}</span>
                  </button>
                </div>
              </div>

              {/* File Upload Shortcut */}
              <div className="p-3.5 rounded-2xl border-2 border-dashed border-border-strong bg-surface-subtle text-center hover:border-accent transition group cursor-pointer">
                <input
                  type="file"
                  id="article-file-upload-input"
                  accept=".txt,.md"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const name = file.name.replace(/\.[^/.]+$/, '');
                    setImportTitle(name);
                    const reader = new FileReader();
                    reader.onload = (event) => {
                      const text = event.target?.result as string;
                      if (text) setImportContent(text);
                    };
                    reader.readAsText(file);
                  }}
                  className="hidden"
                />
                <label htmlFor="article-file-upload-input" className="cursor-pointer block">
                  <FileText className="w-5 h-5 text-accent-text mx-auto mb-1 group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-bold text-accent-text block">
                    {t('reader.import_file_title')}
                  </span>
                  <span className="text-[10px] text-ink-muted">
                    {t('reader.import_file_sub')}
                  </span>
                </label>
              </div>

              <div>
                <label className="text-xs font-bold text-ink-muted block mb-1">{t('reader.import_title_label')}</label>
                <input
                  type="text"
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                  placeholder={t('reader.import_title_ph')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-sm focus:outline-none focus:ring-2 focus:ring-accent-soft font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-ink-muted block mb-1">{t('reader.import_level_label')}</label>
                  <select
                    value={importLevel}
                    onChange={(e) => setImportLevel(e.target.value as CEFRLevel)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs font-bold"
                  >
                    <option value="A2">{t('reader.import_lvl_a2')}</option>
                    <option value="B1">{t('reader.import_lvl_b1')}</option>
                    <option value="B2">{t('reader.import_lvl_b2')}</option>
                    <option value="C1">{t('reader.import_lvl_c1')}</option>
                    <option value="C2">{t('reader.import_lvl_c2')}</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-ink-muted block mb-1">{t('reader.import_cat_label')}</label>
                  <select
                    value={importCategory}
                    onChange={(e) => setImportCategory(e.target.value as ArticleCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs font-bold"
                  >
                    <option value="Custom">{t('reader.import_cat_custom_opt')}</option>
                    <option value="Tech">{t('reader.cat_tech')}</option>
                    <option value="Science">{t('reader.cat_science')}</option>
                    <option value="Story">{t('reader.cat_story')}</option>
                    <option value="News">{t('reader.cat_news')}</option>
                    <option value="Business">{t('reader.cat_business')}</option>
                    <option value="Daily">{t('reader.cat_daily')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-ink-muted block mb-1">
                  {t('reader.import_content_label')}
                </label>
                <textarea
                  value={importContent}
                  onChange={(e) => setImportContent(e.target.value)}
                  placeholder={t('reader.import_content_ph')}
                  rows={6}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent-soft"
                ></textarea>
              </div>

              <div>
                <label className="text-xs font-bold text-ink-muted block mb-1">
                  {t('reader.import_zh_label')}
                </label>
                <textarea
                  value={importTranslation}
                  onChange={(e) => setImportTranslation(e.target.value)}
                  placeholder={t('reader.import_zh_ph')}
                  rows={4}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs focus:outline-none focus:ring-2 focus:ring-accent-soft"
                ></textarea>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleSaveImportArticle}
                  className="flex-1 py-3 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast font-extrabold text-sm transition shadow-md"
                >
                  {t('reader.import_submit')}
                </button>
                <button
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setImportedArticleMeta(null);
                  }}
                  className="px-5 py-3 rounded-xl bg-surface-hover text-ink-secondary font-bold text-xs"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Generate Article Modal */}
      {isGenerateModalOpen && (
        <div
          className="fixed inset-0 z-[60] vm-backdrop-strong flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setIsGenerateModalOpen(false)}
        >
          <div
            ref={generateModalRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('reader.gen_modal_title')}
            className="vm-modal-surface p-6 max-w-lg w-full animate-enter focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-accent-soft text-accent-text border border-[var(--vm-border-strong)] flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-ink text-base">
                    {t('reader.gen_modal_title')}
                  </h3>
                  <p className="text-[10px] text-ink-muted ">{t('reader.gen_modal_sub')}</p>
                </div>
              </div>
              <button
                onClick={() => setIsGenerateModalOpen(false)}
                className="p-1.5 rounded-full text-ink-muted hover:text-ink-secondary"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-ink-muted block mb-1">{t('reader.gen_topic_label')}</label>
                <input
                  type="text"
                  value={genTopic}
                  onChange={(e) => setGenTopic(e.target.value)}
                  placeholder={t('reader.gen_topic_ph')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-accent-soft"
                />

                {/* Quick Topic Chips */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    t('reader.gen_preset_1'),
                    t('reader.gen_preset_2'),
                    t('reader.gen_preset_3'),
                    t('reader.gen_preset_4'),
                    t('reader.gen_preset_5')
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setGenTopic(chip)}
                      className="px-2.5 py-1 rounded-lg bg-surface-hover text-[11px] text-ink-secondary font-medium hover:bg-accent-soft hover:text-accent-text transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-ink-muted block mb-1">{t('reader.gen_level_label')}</label>
                  <select
                    value={genLevel}
                    onChange={(e) => setGenLevel(e.target.value as CEFRLevel)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs font-bold"
                  >
                    <option value="A2">{t('reader.gen_lvl_a2')}</option>
                    <option value="B1">{t('reader.gen_lvl_b1')}</option>
                    <option value="B2">{t('reader.gen_lvl_b2')}</option>
                    <option value="C1">{t('reader.gen_lvl_c1')}</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-ink-muted block mb-1">{t('reader.gen_cat_label')}</label>
                  <select
                    value={genCategory}
                    onChange={(e) => setGenCategory(e.target.value as ArticleCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs font-bold"
                  >
                    <option value="Science">{t('reader.cat_science')}</option>
                    <option value="Tech">{t('reader.cat_tech')}</option>
                    <option value="Story">{t('reader.cat_story')}</option>
                    <option value="News">{t('reader.cat_news')}</option>
                    <option value="Business">{t('reader.cat_business')}</option>
                    <option value="Daily">{t('reader.cat_daily')}</option>
                  </select>
                </div>
              </div>

              {/* Target Words Option */}
              <div className="p-3.5 rounded-2xl bg-accent-soft border border-[var(--vm-border-strong)] ">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useUnmasteredWords}
                    onChange={(e) => setUseUnmasteredWords(e.target.checked)}
                    className="w-4 h-4 rounded text-accent-text focus:ring-accent-soft"
                  />
                  <div>
                    <span className="text-xs font-bold text-accent-text block">
                      {t('reader.gen_srs_title')}
                    </span>
                    <span className="text-[10px] text-accent-text/80 ">
                      {t('reader.gen_srs_desc')}
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleGenerateArticle}
                  disabled={isGeneratingArticle}
                  className="vm-btn-primary flex-1 py-3 text-sm"
                >
                  {isGeneratingArticle ? (
                    <>
                      <Sparkles className="w-4 h-4 animate-spin" />
                      <span>{t('reader.gen_loading')}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{t('reader.gen_submit')}</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => setIsGenerateModalOpen(false)}
                  disabled={isGeneratingArticle}
                  className="px-5 py-3 rounded-xl bg-surface-hover text-ink-secondary font-bold text-xs"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reader In-app Toast (fallback only when global toast not attached) */}
      {!onGlobalToast && readerToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 lg:left-auto lg:right-6 -translate-x-1/2 lg:translate-x-0 z-[80] bg-surface-elevated border border-border-strong text-ink px-4 py-2.5 rounded-lg text-xs sm:text-sm font-medium flex items-center gap-2 animate-enter pointer-events-none"
          style={{ boxShadow: 'var(--vm-shadow-md)' }}
        >
          <span>{readerToast}</span>
        </div>
      )}
    </div>
  );
};
