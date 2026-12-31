import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Sparkles,
  X,
  Send,
  ArrowUp,
  Loader2,
  User,
  Volume2,
  Plus,
  Check,
  Trash2,
  Maximize2,
  PenSquare,
  BookOpen,
  Target,
  Microscope,
  ArrowRight
} from 'lucide-react';
import {
  Word,
  Article,
  ViewTab,
  POS,
  AppSettings,
  DailyStats
} from '../types';
import type { ActiveStudyQuestion } from './StudyHubView';
import { tts } from '../services/tts';
import { storage, getAllWordCategories } from '../services/storage';
import { normalizePos } from '../utils/pos';
import { getWordDisplayDef } from '../utils/wordLang';
import { MarkdownRenderer } from './MarkdownRenderer';
import { buildAIStudyContextStats } from '../utils/aiContext';
import { fetchWithTimeout, isAbortError } from '../utils/aiFetch';
import { AILoadingStatus } from './AILoadingStatus';
import { WashiTape, HoldButton } from './ui';
import { useI18n } from '../i18n';

export interface AITutorPanelProps {
  mode: 'docked' | 'drawer';
  userUid?: string | null;
  currentTab: ViewTab;
  words: Word[];
  articles: Article[];
  dueWordsCount: number;
  dailyStats: DailyStats;
  activeReaderArticleId?: string | null;
  activeStudyQuestion?: ActiveStudyQuestion | null;
  activeInspectedWord?: string | null;
  onAddWords: (newWords: Partial<Word>[]) => any;
  onNavigateToTab: (tab: ViewTab) => void;
  onOpenAdd?: () => void;
  onCloseDrawer?: () => void;
  externalPrompt?: { id: string; text: string } | null;
  onClearExternalPrompt?: () => void;
  settings?: AppSettings;
}

interface CopilotWord {
  term: string;
  pos: POS;
  def: string;
  defEn: string;
  ex: string;
  category?: string;
}

interface CopilotMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp?: number;
  recommendedWords?: CopilotWord[];
  followUpSuggestions?: string[];
  isError?: boolean;
}

const SageAvatar: React.FC<{ onlineDot?: boolean; size?: 'sm' | 'md' }> = ({
  onlineDot = false,
  size = 'sm'
}) => {
  const dim = size === 'md' ? 'w-9 h-9' : 'w-7 h-7';
  const iconDim = size === 'md' ? 'w-[18px] h-[18px]' : 'w-3.5 h-3.5';
  return (
    <div
      className={`relative ${dim} rounded-full bg-success-soft text-success border border-[var(--vm-success-border)] flex items-center justify-center shrink-0`}
    >
      <Sparkles className={iconDim} />
      {onlineDot && (
        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-success-solid border-2 border-ai-panel" />
      )}
    </div>
  );
};

export const AITutorPanel: React.FC<AITutorPanelProps> = ({
  mode,
  userUid,
  currentTab,
  words,
  articles,
  dueWordsCount,
  dailyStats,
  activeReaderArticleId,
  activeStudyQuestion,
  activeInspectedWord,
  onAddWords,
  onNavigateToTab,
  onOpenAdd,
  onCloseDrawer,
  externalPrompt,
  onClearExternalPrompt,
  settings
}) => {
  const { t, lang } = useI18n();
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [savedToastMap, setSavedToastMap] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastExternalIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const speak = (text: string) => {
    tts.speak(text, {
      rate: settings?.speechRate ?? 1.0,
      voiceURI: settings?.voiceURI
    });
  };

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}, externalSignal?: AbortSignal) => {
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
    },
    [settings, userUid]
  );

  const storageScope = userUid || 'guest';
  const storageKey = `vocabmin_copilot_v2_${storageScope}`;

  const [messages, setMessages] = useState<CopilotMessage[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [{ id: 'copilot-init', role: 'model', content: '' }];
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-20)));
    } catch {}
  }, [messages, storageKey]);

  // Reload messages when user scope switches
  const prevStorageKeyRef = useRef(storageKey);
  useEffect(() => {
    if (prevStorageKeyRef.current !== storageKey) {
      prevStorageKeyRef.current = storageKey;
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
            return;
          }
        }
      } catch {}
      setMessages([{ id: 'copilot-init', role: 'model', content: '' }]);
    }
  }, [storageKey]);

  useEffect(() => {
    if (messages.length > 1 || isLoading) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isLoading]);

  const existingTermsSet = useMemo(() => {
    const s = new Set<string>();
    words.forEach((w) => {
      if (w.term) s.add(w.term.trim().toLowerCase());
    });
    return s;
  }, [words]);

  const latestWord = useMemo(() => {
    if (!words.length) return null;
    return [...words].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0];
  }, [words]);

  const activeArticle = useMemo(() => {
    if (currentTab !== 'reader' || !activeReaderArticleId) return null;
    return articles.find((a) => a.id === activeReaderArticleId) || null;
  }, [currentTab, activeReaderArticleId, articles]);

  const contextualChips = useMemo(() => {
    if (activeInspectedWord) {
      return [
        t('ai.chip_word_nuance', { word: activeInspectedWord }),
        t('ai.chip_word_examples', { word: activeInspectedWord })
      ];
    }
    if ((currentTab === 'home' || currentTab === 'review' || currentTab === 'quiz') && activeStudyQuestion) {
      if (!activeStudyQuestion.isAnswered && activeStudyQuestion.mode === 'cloze') {
        return [t('ai.chip_cloze_hint'), t('ai.chip_cloze_grammar')];
      }
      const term = activeStudyQuestion.term;
      return [
        t('ai.chip_study_explain', { term }),
        activeStudyQuestion.options && activeStudyQuestion.options.length > 0
          ? t('ai.chip_study_compare')
          : t('ai.chip_study_examples', { term })
      ];
    }
    if (activeArticle) {
      return [t('ai.chip_article_summary'), t('ai.chip_article_vocab')];
    }
    return [t('ai.pill_explain'), t('ai.pill_check')];
  }, [currentTab, activeStudyQuestion, activeInspectedWord, activeArticle, t]);

  const activeContextBanner = useMemo(() => {
    if (activeInspectedWord) {
      return {
        icon: <Microscope className="w-3.5 h-3.5 text-accent-text shrink-0" />,
        label: t('ai.ctx_word', { word: activeInspectedWord })
      };
    }
    if ((currentTab === 'home' || currentTab === 'review' || currentTab === 'quiz') && activeStudyQuestion) {
      const prefix = activeStudyQuestion.mode === 'speedQuiz' ? t('ai.ctx_speed_quiz') : t('ai.ctx_quiz');
      const hideTarget = !activeStudyQuestion.isAnswered && activeStudyQuestion.mode === 'cloze';
      return {
        icon: <Target className="w-3.5 h-3.5 text-success shrink-0" />,
        label: activeStudyQuestion.isAnswered
          ? `${prefix}: ${activeStudyQuestion.term} (${activeStudyQuestion.def})`
          : hideTarget
          ? t('ai.ctx_cloze_hidden', { prefix })
          : `${prefix}: ${activeStudyQuestion.term}`
      };
    }
    if (activeArticle) {
      return {
        icon: <BookOpen className="w-3.5 h-3.5 text-info shrink-0" />,
        label: t('ai.ctx_reading', { title: activeArticle.title })
      };
    }
    return null;
  }, [currentTab, activeStudyQuestion, activeInspectedWord, activeArticle, t]);

  const handleSaveWord = (w: CopilotWord) => {
    const cleanTerm = w.term.trim();
    if (!cleanTerm) return;
    const cleanCat = (w.category || '').trim();
    onAddWords([
      {
        term: cleanTerm,
        pos: normalizePos(w.pos),
        def: w.def.trim(),
        defEn: (w.defEn || '').trim(),
        ex: (w.ex || '').trim(),
        category: cleanCat && cleanCat !== '未分類' ? cleanCat : undefined
      }
    ]);
    setSavedToastMap((prev) => ({ ...prev, [cleanTerm.toLowerCase()]: true }));
  };

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      const promptText = (overridePrompt ?? input).trim();
      if (!promptText || isLoading) return;
      if (!overridePrompt) setInput('');

      const userMsg: CopilotMessage = {
        id: `cu-${Date.now()}`,
        role: 'user',
        content: promptText,
        timestamp: Date.now()
      };

      const historyForApi = messages
        .filter((m) => !m.isError && m.id !== 'copilot-init')
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const studyStats = buildAIStudyContextStats(words, dailyStats);
        const response = await apiFetch(
          '/api/ai/assistant',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'tutor',
              uiLang: lang,
              userPrompt: promptText,
              messages: historyForApi,
              currentArticle: activeArticle,
              existingWordsSummary: studyStats.existingWordsSummary,
              screenContext: {
                currentTab,
                totalWordsCount: studyStats.totalWordsCount,
                totalDefinitionsCount: studyStats.totalDefinitionsCount,
                dueWordsCount,
                dailyStreak: studyStats.dailyStreak,
                levelDistribution: studyStats.levelDistribution,
                categoryBreakdown: studyStats.categoryBreakdown,
                totalArticlesCount: articles.length,
                isReadingArticle: !!activeArticle,
                activeArticleTitle: activeArticle?.title,
                activeStudyQuestion:
                  (currentTab === 'home' || currentTab === 'review' || currentTab === 'quiz') &&
                  activeStudyQuestion
                    ? activeStudyQuestion.isAnswered
                      ? activeStudyQuestion
                      : {
                          ...activeStudyQuestion,
                          term:
                            activeStudyQuestion.mode === 'cloze'
                              ? ''
                              : activeStudyQuestion.term,
                          def: '',
                          defEn: undefined,
                          options:
                            activeStudyQuestion.mode === 'cloze'
                              ? []
                              : activeStudyQuestion.options
                        }
                    : null,
                activeInspectedWord,
                allCategories: getAllWordCategories(words, settings)
              }
            })
          },
          controller.signal
        );

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || t('ai.err_unavailable'));
        }

        const replyText = typeof data.reply === 'string' ? data.reply.trim() : '';
        const recWords = Array.isArray(data.recommendedWords) ? data.recommendedWords : [];
        if (!replyText && recWords.length === 0) {
          throw new Error(data.error || t('ai.err_empty'));
        }

        const botMsg: CopilotMessage = {
          id: `cb-${Date.now()}`,
          role: 'model',
          content: replyText || t('ai.recommended_intro'),
          timestamp: Date.now(),
          recommendedWords: recWords,
          followUpSuggestions: Array.isArray(data.followUpSuggestions)
            ? data.followUpSuggestions
            : []
        };

        setMessages((prev) => [...prev, botMsg]);
      } catch (err: any) {
        if (isAbortError(err)) return;
        setMessages((prev) => [
          ...prev,
          {
            id: `cerr-${Date.now()}`,
            role: 'model',
            content: `**${t('ai.err_prefix')}**: ${err.message || t('ai.err_network_hint')}`,
            timestamp: Date.now(),
            isError: true
          }
        ]);
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [
      input,
      isLoading,
      messages,
      words,
      dailyStats,
      apiFetch,
      lang,
      activeArticle,
      currentTab,
      dueWordsCount,
      articles.length,
      activeStudyQuestion,
      activeInspectedWord,
      settings,
      t
    ]
  );

  // Trigger external prompt (e.g., from HomeView Try chips)
  useEffect(() => {
    if (externalPrompt && externalPrompt.id !== lastExternalIdRef.current) {
      lastExternalIdRef.current = externalPrompt.id;
      handleSend(externalPrompt.text);
      onClearExternalPrompt?.();
    }
  }, [externalPrompt, handleSend, onClearExternalPrompt]);

  const handleClear = () => {
    setMessages([{ id: 'copilot-init', role: 'model', content: '' }]);
  };

  const formatMsgTime = (ts?: number) => {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-TW', {
        hour: 'numeric',
        minute: '2-digit'
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  const isDocked = mode === 'docked';

  return (
    <div
      className={`relative flex flex-col h-full min-h-0 overflow-hidden ${
        isDocked
          ? 'bg-ai-panel border-l border-border-subtle'
          : 'bg-canvas/40'
      }`}
    >
      {/* Docked top sage washi tape */}
      {isDocked && (
        <WashiTape
          variant="sage"
          className="absolute top-0 left-1/2 -translate-x-1/2 w-24 h-4 -rotate-1 z-20"
        />
      )}

      {/* Header */}
      <div
        className={`px-4 flex items-center justify-between shrink-0 border-b border-border-subtle ${
          isDocked
            ? 'pt-5 pb-3 bg-ai-panel'
            : 'py-3 bg-surface-subtle pt-safe'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <SageAvatar onlineDot={isDocked} size={isDocked ? 'md' : 'sm'} />
          <div className="min-w-0">
            <div className="font-serif text-[17px] font-medium text-ink leading-tight truncate">
              {t('ai.title')}
            </div>
            {isDocked && (
              <div className="text-[11px] text-ink-secondary leading-tight truncate mt-0.5">
                {t('ai.subtitle')}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <HoldButton
            iconOnly
            onComplete={handleClear}
            ariaLabel={isDocked ? t('ai.new_chat') : t('ai.fab_clear')}
            title={isDocked ? t('ai.new_chat') : t('ai.fab_clear')}
            className="vm-btn-ghost vm-hit-44-y min-w-[34px] min-h-[34px]"
          >
            {isDocked ? <PenSquare className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
          </HoldButton>
          <button
            type="button"
            onClick={() => {
              onCloseDrawer?.();
              onNavigateToTab('ai');
            }}
            aria-label={t('ai.fab_expand')}
            title={t('ai.fab_expand')}
            className="vm-btn-ghost vm-hit-44-y min-w-[34px] min-h-[34px]"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          {!isDocked && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label={t('ai.fab_close')}
              title={t('ai.fab_close')}
              className="vm-btn-ghost min-w-[34px] min-h-[34px]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Active Context Banner */}
      {activeContextBanner && (
        <div className="px-4 py-2 bg-surface-subtle/70 border-b border-border-subtle flex items-center gap-2 text-xs font-medium text-ink-secondary shrink-0">
          {activeContextBanner.icon}
          <span className="truncate">{activeContextBanner.label}</span>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto vm-scrollbar px-4 py-4 space-y-4">
        {messages.map((m) => {
          const renderedContent = m.id === 'copilot-init' ? t('ai.fab_welcome') : m.content;
          const timeStr = formatMsgTime(m.timestamp);
          return (
            <div key={m.id} className="space-y-2.5">
              <div
                className={`flex gap-2.5 ${
                  m.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {m.role === 'model' && <SageAvatar size="sm" />}

                <div className="min-w-0 max-w-[86%] space-y-2">
                  <div
                    className={`px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm ${
                      m.role === 'user'
                        ? 'vm-bubble-user'
                        : m.isError
                        ? 'bg-danger-soft text-danger border border-[var(--vm-danger-border)] rounded-xl'
                        : 'vm-bubble-ai'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{renderedContent}</p>
                    ) : (
                      <MarkdownRenderer content={renderedContent} />
                    )}

                    {/* Real-data interactive starter card on docked initial bubble */}
                    {isDocked && m.id === 'copilot-init' && messages.length === 1 && latestWord && (
                      <div className="mt-3 pt-2.5 border-t border-border-subtle space-y-2.5">
                        <p className="text-[11px] text-ink-muted">{t('ai.starter_card_hint')}</p>
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-surface-subtle/75 border border-border-subtle">
                          <div className="min-w-0">
                            <span className="font-semibold text-[13px] text-ink">
                              {latestWord.term}
                            </span>
                            <span className="ml-2 text-xs text-ink-secondary truncate">
                              {getWordDisplayDef(latestWord, lang)}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={t('list.speak')}
                            onClick={() => speak(latestWord.term)}
                            className="text-ink-muted hover:text-accent-text shrink-0 cursor-pointer p-1"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleSend(
                                lang === 'en'
                                  ? `Give me a simpler example sentence with "${latestWord.term}".`
                                  : `請用「${latestWord.term}」造一個更簡單的生活例句。`
                              )
                            }
                            className="vm-chip text-[11px] font-medium px-2.5 py-1 cursor-pointer"
                          >
                            {t('ai.quick_simpler')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleSend(
                                lang === 'en'
                                  ? `Write a short 2-line TV dialogue using "${latestWord.term}".`
                                  : `請用「${latestWord.term}」寫一段 2 句美劇風格對話。`
                              )
                            }
                            className="vm-chip text-[11px] font-medium px-2.5 py-1 cursor-pointer"
                          >
                            {t('ai.quick_dialogue')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleSend(
                                lang === 'en'
                                  ? `Quiz me on "${latestWord.term}" with a multiple choice question.`
                                  : `請用「${latestWord.term}」出一題四選一小測驗。`
                              )
                            }
                            className="vm-chip text-[11px] font-medium px-2.5 py-1 cursor-pointer"
                          >
                            {t('ai.quick_quiz')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {timeStr && m.role === 'user' && (
                    <div className="text-[10.5px] text-ink-muted text-right pr-1 tabular-nums">
                      {timeStr}
                    </div>
                  )}

                  {/* Recommended Words */}
                  {m.recommendedWords && m.recommendedWords.length > 0 && (
                    <div className="bg-surface-subtle border border-border-subtle rounded-xl p-2.5 space-y-2">
                      {m.recommendedWords.map((w, i) => {
                        const key = w.term.trim().toLowerCase();
                        const isSaved = existingTermsSet.has(key) || savedToastMap[key];
                        return (
                          <div
                            key={i}
                            className="bg-surface p-2.5 rounded-lg border border-border-subtle flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-xs text-ink truncate">
                                  {w.term}
                                </span>
                                <span className="text-[10px] font-mono text-ink-muted">
                                  {w.pos}
                                </span>
                                <button
                                  type="button"
                                  aria-label={t('list.speak')}
                                  onClick={() => speak(w.term)}
                                  className="text-ink-muted hover:text-accent-text cursor-pointer"
                                >
                                  <Volume2 className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="text-xs text-ink-secondary truncate">{w.def}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSaveWord(w)}
                              disabled={isSaved}
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0 flex items-center gap-1 cursor-pointer ${
                                isSaved
                                  ? 'bg-success-soft text-success border border-[var(--vm-success-border)]'
                                  : 'vm-btn-primary'
                              }`}
                            >
                              {isSaved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                              <span>{isSaved ? t('ai.saved') : t('ai.save_word')}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Follow-up suggestions */}
                  {m.role === 'model' &&
                    m.followUpSuggestions &&
                    m.followUpSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.followUpSuggestions.map((s, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSend(s)}
                            disabled={isLoading}
                            className="vm-chip text-[11px] px-2.5 py-1 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{s}</span>
                            <ArrowRight className="w-2.5 h-2.5 shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                </div>

                {m.role === 'user' && !isDocked && (
                  <div className="w-7 h-7 rounded-lg bg-surface-subtle border border-border-subtle text-ink-secondary flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isLoading && (
          <AILoadingStatus
            compact
            label={t('common.loading')}
            onCancel={() => {
              abortRef.current?.abort();
              setIsLoading(false);
            }}
          />
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Bottom Composer */}
      {isDocked ? (
        <div className="p-3.5 bg-ai-panel border-t border-border-subtle/70 space-y-2.5 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="rounded-2xl bg-surface-elevated border border-border-strong/80 p-2.5 shadow-sm focus-within:border-accent transition"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('ai.ask_anything')}
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none px-1 pb-2"
            />
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1">
                {onOpenAdd && (
                  <button
                    type="button"
                    onClick={onOpenAdd}
                    aria-label={t('nav.add_word')}
                    title={t('nav.add_word')}
                    className="vm-hit-44 w-7 h-7 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-hover flex items-center justify-center transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                aria-label={t('ai.fab_send')}
                className="w-8 h-8 rounded-full bg-accent text-accent-contrast hover:bg-accent-hover disabled:bg-surface-hover disabled:text-ink-muted flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed shadow-sm"
              >
                {isLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {contextualChips.map((chip, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleSend(chip)}
                disabled={isLoading}
                className="px-3 py-1 rounded-full bg-surface-elevated border border-border-subtle text-[11.5px] font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="px-3.5 py-2.5 bg-surface-subtle/70 border-t border-border-subtle flex flex-wrap gap-1.5 shrink-0">
            {contextualChips.map((chip, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleSend(chip)}
                disabled={isLoading}
                className="vm-chip text-[11px] font-medium px-2.5 py-1.5 text-left leading-snug cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 bg-surface-elevated border-t border-border-subtle flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('ai.fab_placeholder')}
              className="vm-input flex-1 px-3 py-2 min-h-[42px] text-base sm:text-sm min-w-0"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              aria-label={t('ai.fab_send')}
              className="vm-btn-primary min-w-[42px] min-h-[42px] shrink-0"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>
        </>
      )}
    </div>
  );
};
