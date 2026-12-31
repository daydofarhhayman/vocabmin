import { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { Word, WordGroup, DailyStats, AppSettings, ViewTab, Article, ReaderSettings } from './types';
import { storage, DEFAULT_SETTINGS, DEFAULT_READER_SETTINGS, getLocalDateString, getAllWordCategories } from './services/storage';
import { I18nProvider, loadDeviceUiPrefs, saveDeviceUiPrefs, translate } from './i18n';
import { SettingsProvider } from './contexts/SettingsContext';
import { resolveNotionAccent } from './utils/accent';
import { clearUserUiEphemeral, executeSafeCategoryMerge } from './utils/categoryHelpers';
import { applySRSDecay } from './services/srs';
import { prepareWordsToAdd, sanitizeExtensionWordPayload, mergeImportedWords, mergeDailyStats } from './utils/wordBatch';
import {
  executeCloudPullReconciliation,
  executeDeleteCategory,
  executeManualPush,
  executeRenameCategory,
  executeUpdateTermsCategory,
  type SyncAdapter
} from './utils/syncOrchestrator';
import { Header } from './components/Header';
import { DesktopSidebar } from './components/DesktopSidebar';
import { MobileNav } from './components/MobileNav';
import { HomeView } from './components/HomeView';
import { AITutorPanel } from './components/AITutorPanel';
import { FloatingAIAssistant } from './components/FloatingAIAssistant';
import { ConfirmModal } from './components/ConfirmModal';

// Performance optimization: Lazy-load heavy views & modals
const StudyHubView = lazy(() => import('./components/StudyHubView').then((m) => ({ default: m.StudyHubView })));
const WordListView = lazy(() => import('./components/WordListView').then((m) => ({ default: m.WordListView })));
const AIAssistantView = lazy(() => import('./components/AIAssistantView').then((m) => ({ default: m.AIAssistantView })));
const ArticleReaderView = lazy(() => import('./components/ArticleReaderView').then((m) => ({ default: m.ArticleReaderView })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })));
const AddWordModal = lazy(() => import('./components/AddWordModal').then((m) => ({ default: m.AddWordModal })));
const EditWordModal = lazy(() => import('./components/EditWordModal').then((m) => ({ default: m.EditWordModal })));
const WordDetailModal = lazy(() => import('./components/WordDetailModal').then((m) => ({ default: m.WordDetailModal })));
const CambridgeModal = lazy(() => import('./components/CambridgeModal').then((m) => ({ default: m.CambridgeModal })));
const CategoryManagerModal = lazy(() => import('./components/CategoryManagerModal').then((m) => ({ default: m.CategoryManagerModal })));
import { LoginView } from './components/LoginView';
import { normalizePos } from './utils/pos';
import { User } from 'firebase/auth';
import { HomeConfig, loadHomeConfig, saveHomeConfig, DEFAULT_HOME_CONFIG } from './utils/homeConfig';
import {
  addDeletedDefaultArticleId,
  buildRestoredArticles,
  clearDeletedDefaultArticleIds,
  countMissingDefaultArticles,
  filterDeletedDefaultArticles,
  loadDeletedDefaultArticleIds,
  mergeArticleRecords
} from './utils/articleDeletion';
import type { ActiveStudyQuestion } from './components/StudyHubView';

const ProgressView = lazy(() => import('./components/ProgressView').then((m) => ({ default: m.ProgressView })));

const normalizeCategory = (cat?: string): string | undefined => {
  const clean = (cat || '').trim();
  if (!clean || clean === '未分類' || clean.toLowerCase() === 'uncategorized') {
    return undefined;
  }
  return clean;
};

export default function App() {
  // Core Data State
  const [words, setWords] = useState<Word[]>([]);
  const wordsRef = useRef<Word[]>([]);
  useEffect(() => {
    wordsRef.current = words;
  }, [words]);
  const [articles, setArticles] = useState<Article[]>([]);
  const articlesRef = useRef<Article[]>([]);
  useEffect(() => {
    articlesRef.current = articles;
  }, [articles]);
  const [dailyStats, setDailyStats] = useState<DailyStats>({});
  const dailyStatsRef = useRef<DailyStats>({});
  useEffect(() => {
    dailyStatsRef.current = dailyStats;
  }, [dailyStats]);
  const [settings, setSettings] = useState<AppSettings>(() => {
    const prefs = loadDeviceUiPrefs();
    return {
      ...DEFAULT_SETTINGS,
      lang: prefs.lang,
      darkMode: prefs.darkMode
    };
  });
  const settingsRef = useRef<AppSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);

  const homeConfigRef = useRef<HomeConfig>(DEFAULT_HOME_CONFIG);
  const lastPulledSyncRef = useRef<{ uid: string; lastSyncedAt?: number; hasSynced?: boolean }>({
    uid: ''
  });
  const activeUidRef = useRef<string | undefined>(undefined);

  const syncAdapter = useMemo<SyncAdapter>(
    () => ({
      syncFromCloud: async (uid) => {
        activeUidRef.current = uid;
        const res = await storage.syncFromCloud(uid);
        lastPulledSyncRef.current = {
          uid,
          lastSyncedAt: res?.lastSyncedAt ?? storage.getLastCloudSyncedAt(uid),
          hasSynced: res?.hasSynced
        };
        return res;
      },
      syncToCloud: (w, st, se, ar, hc, rs, uid, opts) =>
        storage.syncToCloud(w, st, se, ar, hc, rs, uid, opts),
      clearCloudWords: (uid, opts) => storage.clearCloudWords(uid, opts),
      deleteCloudWordsByIds: (ids, uid) => storage.deleteCloudWordsByIds(ids, uid),
      upsertCloudWords: (w, uid) => storage.upsertCloudWords(w, uid),
      saveCloudStats: (st, uid) => storage.saveCloudStats(st, uid),
      saveCloudSettings: (se, uid) => storage.saveCloudSettings(se, uid),
      saveCloudArticles: (ar, uid) => storage.saveCloudArticles(ar, uid),
      saveCloudHomeConfig: (hc, uid) => storage.saveCloudHomeConfig(hc, uid),
      saveCloudReaderSettings: (rs, uid) => storage.saveCloudReaderSettings(rs, uid),
      renameCloudCategory: (oldCat, newCat, affected, uid) =>
        storage.renameCloudCategory(oldCat, newCat, affected, uid),
      deleteCloudCategory: (cat, affected, uid) => storage.deleteCloudCategory(cat, affected, uid),
      batchUpdateCloudWordsCategory: (affected, newCat, terms, uid) =>
        storage.batchUpdateCloudWordsCategory(affected, newCat, terms, uid),
      getSyncMeta: (uid) => storage.getSyncMeta(uid),
      getLastCloudSyncedAt: (uid) => storage.getLastCloudSyncedAt(uid),
      setLastCloudSyncedAt: (ts, uid) => storage.setLastCloudSyncedAt(ts, uid),
      markWordsDirty: (ids, uid) => storage.markWordsDirty(ids, uid),
      clearDirtyWords: (ids, uid, upTo) => storage.clearDirtyWords(ids, uid, upTo),
      clearDeletedWords: (ids, uid, upTo) => storage.clearDeletedWords(ids, uid, upTo),
      clearPendingClearAll: (uid, upTo) => storage.clearPendingClearAll(uid, upTo),
      markSettingsDirty: (uid) => storage.markSettingsDirty(uid),
      clearSettingsDirty: (uid, upTo) => storage.clearSettingsDirty(uid, upTo),
      clearStatsDirty: (uid, upTo) => storage.clearStatsDirty(uid, upTo),
      deleteWordMeta: (terms, uid) => storage.deleteWordMeta(terms, uid),
      saveLocalWords: (w, uid) => storage.saveLocalWords(w, uid),
      saveLocalStats: (st, uid) => storage.saveLocalStats(st, uid),
      saveLocalSettings: (se, uid) => storage.saveLocalSettings(se, uid),
      saveLocalArticles: (ar, uid) => storage.saveLocalArticles(ar, uid),
      saveLocalHomeConfig: (hc, uid) => saveHomeConfig(hc, uid),
      saveLocalReaderSettings: (rs, uid) => storage.saveLocalReaderSettings(rs, uid),
      getLocalReaderSettings: (uid) => storage.getLocalReaderSettings(uid),
      applyDecay: (w) => applySRSDecay(w),
      mergeArticles: (local, cloud) => {
        const uid = activeUidRef.current || lastPulledSyncRef.current.uid || storage.getCurrentUser()?.uid;
        const meta = lastPulledSyncRef.current;
        const lastSyncedAt =
          meta.uid === uid
            ? meta.lastSyncedAt ?? (uid ? storage.getLastCloudSyncedAt(uid) : undefined)
            : uid
            ? storage.getLastCloudSyncedAt(uid)
            : undefined;
        const cloudHasSynced = meta.uid === uid ? meta.hasSynced : undefined;
        const deletedDefaultIds = loadDeletedDefaultArticleIds(uid);
        const res = mergeArticleRecords(cloud, local, lastSyncedAt, {
          deletedDefaultIds,
          cloudHasSynced
        });
        if (uid && res.cloudIdsToDelete.length > 0) {
          res.cloudIdsToDelete.forEach((id) => {
            storage.deleteCloudArticle(id, uid).catch(console.error);
          });
        }
        return { merged: res.merged, changed: res.changed };
      }
    }),
    []
  );
  const allCategories = useMemo(
    () => getAllWordCategories(words, settings),
    [words, settings]
  );
  const [activeStudyQuestion, setActiveStudyQuestion] = useState<ActiveStudyQuestion | null>(null);

  // Authentication State
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    activeUidRef.current = user?.uid;
  }, [user]);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Navigation State
  const [currentTab, setCurrentTab] = useState<ViewTab>('home');
  const currentTabRef = useRef<ViewTab>('home');
  useEffect(() => {
    currentTabRef.current = currentTab;
  }, [currentTab]);
  const [initialAIPrompt, setInitialAIPrompt] = useState<{ id: string; text: string } | null>(null);
  const [activeReaderArticleId, setActiveReaderArticleId] = useState<string | null>(null);

  const navigateToTab = useCallback((nextTab: ViewTab) => {
    if (currentTabRef.current === 'reader' || nextTab === 'reader') {
      setActiveReaderArticleId(null);
    }
    setCurrentTab(nextTab);
  }, []);

  // Modals & UI Feedback State
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalInitialTerm, setAddModalInitialTerm] = useState<string>('');
  const [addModalInitialCategory, setAddModalInitialCategory] = useState<string | undefined>(undefined);
  const [initialStudyCategory, setInitialStudyCategory] = useState<string | undefined>(undefined);
  const [initialListCategory, setInitialListCategory] = useState<string | undefined>(undefined);
  const [selectedListCategory, setSelectedListCategory] = useState<string>('all');
  const [isCatManagerOpen, setIsCatManagerOpen] = useState<boolean>(false);
  const [dockedAIPrompt, setDockedAIPrompt] = useState<{ id: string; text: string } | null>(null);
  const [isWordListBatchActive, setIsWordListBatchActive] = useState(false);
  const [editModalWord, setEditModalWord] = useState<Word | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [homeConfig, setHomeConfig] = useState<HomeConfig>(() => loadHomeConfig());
  useEffect(() => {
    homeConfigRef.current = homeConfig;
  }, [homeConfig]);
  const [cambridgeWord, setCambridgeWord] = useState<string | null>(null);
  const [detailWordGroup, setDetailWordGroup] = useState<WordGroup | null>(null);

  const handleOpenWordDetail = useCallback((selectedWord: Word) => {
    const matchingEntries = words.filter(
      (w) => w.term.trim().toLowerCase() === selectedWord.term.trim().toLowerCase()
    );
    const entries = matchingEntries.length > 0 ? matchingEntries : [selectedWord];
    const minLevel = Math.min(...entries.map((e) => e.level || 0));
    const minNextReview = Math.min(...entries.map((e) => e.nextReview || Date.now()));
    const maxLastReview = Math.max(...entries.map((e) => e.lastReview || 0));
    const avgInterval = Math.round(
      entries.reduce((acc, curr) => acc + (curr.interval || 1), 0) / entries.length
    );

    setDetailWordGroup({
      term: selectedWord.term,
      entries,
      category: entries.find((e) => e.category)?.category || selectedWord.category,
      phonetic: entries.find((e) => e.phonetic)?.phonetic || selectedWord.phonetic,
      isStarred: entries.some((e) => e.isStarred),
      minLevel,
      interval: avgInterval,
      nextReview: minNextReview,
      lastReview: maxLastReview
    });
  }, [words]);

  // Keep detailWordGroup reactive to changes in words
  const currentDetailWordGroup = useMemo<WordGroup | null>(() => {
    if (!detailWordGroup) return null;
    const clean = detailWordGroup.term.trim().toLowerCase();
    const matchingEntries = words.filter((w) => w.term.trim().toLowerCase() === clean);
    if (matchingEntries.length === 0) return null;
    const minLevel = Math.min(...matchingEntries.map((e) => e.level || 0));
    const minNextReview = Math.min(...matchingEntries.map((e) => e.nextReview || Date.now()));
    const maxLastReview = Math.max(...matchingEntries.map((e) => e.lastReview || 0));
    const avgInterval = Math.round(
      matchingEntries.reduce((acc, curr) => acc + (curr.interval || 1), 0) / matchingEntries.length
    );
    return {
      term: matchingEntries[0].term,
      entries: matchingEntries,
      category: matchingEntries.find((e) => e.category)?.category,
      phonetic: matchingEntries.find((e) => e.phonetic)?.phonetic,
      isStarred: matchingEntries.some((e) => e.isStarred),
      minLevel,
      interval: avgInterval,
      nextReview: minNextReview,
      lastReview: maxLastReview
    };
  }, [detailWordGroup, words]);

  const handleUpdateHomeConfig = useCallback((newConfig: HomeConfig) => {
    setHomeConfig(newConfig);
    saveHomeConfig(newConfig, user?.uid);
    if (user) {
      storage.saveCloudHomeConfig(newConfig, user.uid).catch(console.error);
    }
  }, [user]);

  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: 'danger' | 'warning' | 'info' | 'success';
    confirmText?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const handleArticlesChange = useCallback((updated: Article[]) => {
    setArticles(updated);
    storage.saveLocalArticles(updated, user?.uid);
    if (user) {
      storage.saveCloudArticles(updated, user.uid).catch(console.error);
    }
  }, [user]);

  const handleOpenArticleInReader = useCallback((article: Article) => {
    const updated = storage.saveArticle(article, user?.uid);
    setArticles(updated);
    if (user) {
      storage.saveCloudArticles(updated, user.uid).catch(console.error);
    }
    setActiveReaderArticleId(article.id);
    setCurrentTab('reader');
    showToast(translate(settingsRef.current.lang, 'toast.article_opened', { title: article.title }));
  }, [user, showToast]);

  const handleSaveArticle = useCallback((article: Article) => {
    const updated = storage.saveArticle(article, user?.uid);
    setArticles(updated);
    if (user) {
      storage.saveCloudArticles(updated, user.uid).catch(console.error);
    }
    showToast(translate(settingsRef.current.lang, 'toast.article_saved', { title: article.title }));
  }, [user, showToast]);

  const handleClearAllArticles = useCallback(() => {
    storage.clearAllArticles(user?.uid);
    setArticles([]);
    if (user) {
      storage.clearCloudArticles(user.uid).catch(console.error);
    }
    showToast(translate(settingsRef.current.lang, 'toast.articles_cleared'));
  }, [user, showToast]);

  const handleDeleteArticle = useCallback((idOrTitle: string) => {
    const clean = (idOrTitle || '').trim().toLowerCase();
    const currentArticles = articlesRef.current;
    const matched = currentArticles.find(
      (a) => a.id === idOrTitle || (a.title && a.title.trim().toLowerCase() === clean)
    );
    const targetId = matched ? matched.id : idOrTitle;
    const targetTitle = matched ? matched.title : idOrTitle;

    addDeletedDefaultArticleId(targetId, user?.uid);
    const updated = storage.deleteArticle(targetId, user?.uid);
    articlesRef.current = updated;
    setArticles(updated);
    setActiveReaderArticleId((curr) => (curr === targetId ? null : curr));
    if (user) {
      storage.deleteCloudArticle(targetId, user.uid).catch(console.error);
    }
    showToast(translate(settingsRef.current.lang, 'toast.article_deleted', { title: targetTitle }));
  }, [user, showToast]);

  const handleRestoreDefaultArticles = useCallback(() => {
    clearDeletedDefaultArticleIds(user?.uid);
    const { restored, restoredCount } = buildRestoredArticles(articlesRef.current);
    if (restoredCount > 0) {
      articlesRef.current = restored;
      handleArticlesChange(restored);
    }
    showToast(
      translate(settingsRef.current.lang, 'toast.default_articles_restored', {
        count: restoredCount
      })
    );
  }, [user, handleArticlesChange, showToast]);

  const missingDefaultArticlesCount = useMemo(
    () => countMissingDefaultArticles(articles),
    [articles]
  );

  // 1. Initial Load: Listen to Firebase Auth state & load user-scoped data
  useEffect(() => {
    const unsubscribe = storage.onAuthChanged(async (currentUser, isReady) => {
      setIsAuthChecking(false);
      setUser(currentUser);

      if (currentUser) {
        const uiLang = settingsRef.current?.lang || loadDeviceUiPrefs().lang;
        const welcomeName = currentUser.isAnonymous
          ? translate(uiLang, 'auth.guest_name')
          : (currentUser.displayName || currentUser.email?.split('@')[0] || 'User');
        showToast(translate(uiLang, 'auth.welcome_back', { name: welcomeName }));

        // 1. Load user-scoped local cache for instant UI rendering
        const localWords = storage.getLocalWords(currentUser.uid);
        const localStats = storage.getLocalStats(currentUser.uid);
        const localSettings = storage.getLocalSettings(currentUser.uid);
        const localArticles = filterDeletedDefaultArticles(
          storage.getLocalArticles(currentUser.uid),
          loadDeletedDefaultArticleIds(currentUser.uid)
        );
        const localHome = loadHomeConfig(currentUser.uid);
        const localReader = storage.getLocalReaderSettings(currentUser.uid);
        const devicePrefs = loadDeviceUiPrefs();
        const hydratedSettings: AppSettings = {
          ...localSettings,
          lang: devicePrefs.hasExplicitLang ? devicePrefs.lang : (localSettings.lang || devicePrefs.lang),
          darkMode: devicePrefs.hasExplicitDarkMode ? devicePrefs.darkMode : Boolean(localSettings.darkMode)
        };

        settingsRef.current = hydratedSettings;
        setSettings(hydratedSettings);
        setReaderSettings(localReader);
        setDailyStats(localStats);
        setArticles(localArticles);
        setHomeConfig(localHome);

        const { updated } = applySRSDecay(localWords);
        wordsRef.current = updated;
        setWords(updated);

        // 2. Reconcile with cloud via shared orchestrator (S-A1, M-A2, M-A4, M-A5)
        try {
          await executeCloudPullReconciliation({
            uid: currentUser.uid,
            adapter: syncAdapter,
            getLocalSnapshot: () => ({
              words: wordsRef.current,
              stats: dailyStatsRef.current,
              settings: settingsRef.current,
              articles: articlesRef.current,
              homeConfig: homeConfigRef.current
            }),
            onApplyLocalState: (state) => {
              wordsRef.current = state.words;
              setWords(state.words);
              dailyStatsRef.current = state.stats;
              setDailyStats(state.stats);
              settingsRef.current = state.settings;
              setSettings(state.settings);
              saveDeviceUiPrefs({ lang: state.settings.lang, darkMode: state.settings.darkMode });
              articlesRef.current = state.articles;
              setArticles(state.articles);
              setReaderSettings(storage.getLocalReaderSettings(currentUser.uid));
              if (state.homeConfig) {
                homeConfigRef.current = state.homeConfig;
                setHomeConfig(state.homeConfig);
              }
            }
          });
        } catch (syncErr) {
          console.warn('Initial cloud sync error:', syncErr);
        }
      } else {
        // Logged out: Clear all in-memory account state while preserving device UI prefs (lang & darkMode)
        const devicePrefs = loadDeviceUiPrefs();
        wordsRef.current = [];
        setWords([]);
        setDailyStats({});
        setArticles([]);
        setReaderSettings(DEFAULT_READER_SETTINGS);
        setSettings({
          ...DEFAULT_SETTINGS,
          lang: devicePrefs.lang,
          darkMode: devicePrefs.darkMode
        });
        setHomeConfig(DEFAULT_HOME_CONFIG);
      }
    });

    return () => unsubscribe();
  }, [showToast]);

  // Apply Dark Mode, Font Scale, Accent, HTML Lang & Document Title
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', Boolean(settings.darkMode));
    root.setAttribute('data-accent', resolveNotionAccent(settings.accentColor));
    root.lang = settings.lang === 'en' ? 'en' : 'zh-TW';
    document.title = (settings.appNickname || 'VocabMin').trim() || 'VocabMin';

    // Keep body theme-simple consistent with Notion flat surfaces
    document.body.classList.add('theme-simple');

    root.classList.toggle('font-scale-medium', settings.fontSize === 'medium');
    root.classList.toggle('font-scale-large', settings.fontSize === 'large');
  }, [settings.darkMode, settings.accentColor, settings.fontSize, settings.lang, settings.appNickname]);

  // Count due words today
  const dueWordsCount = useMemo(() => {
    const now = Date.now();
    return words.filter((w) => (w.nextReview || 0) <= now).length;
  }, [words]);

  // Record daily activity helper (with monotonic statsDirtyAt tracking)
  const recordActivity = useCallback(
    (type: 'added' | 'reviewed' | 'quizzes', increment: number = 1) => {
      const today = getLocalDateString();
      setDailyStats((prev) => {
        const base = dailyStatsRef.current || prev;
        const current = base[today] || { added: 0, reviewed: 0, quizzes: 0 };
        const updated = {
          ...base,
          [today]: {
            ...current,
            [type]: (current[type] || 0) + increment
          }
        };
        dailyStatsRef.current = updated;
        storage.saveLocalStats(updated, user?.uid);
        const statsTs = storage.markStatsDirty(user?.uid);
        if (user) {
          storage.saveCloudStats(updated, user.uid)
            .then((ok) => {
              if (ok) storage.clearStatsDirty(user.uid, statsTs);
            })
            .catch(console.error);
        }
        return updated;
      });
    },
    [user]
  );

  // Settings update handler
  const handleUpdateSettings = useCallback(
    (newSettings: Partial<AppSettings>) => {
      if (newSettings.lang !== undefined || newSettings.darkMode !== undefined) {
        saveDeviceUiPrefs({
          ...(newSettings.lang !== undefined ? { lang: newSettings.lang, hasExplicitLang: true } : {}),
          ...(newSettings.darkMode !== undefined ? { darkMode: newSettings.darkMode, hasExplicitDarkMode: true } : {})
        });
      }
      setSettings((prev) => {
        const base = settingsRef.current || prev;
        const merged = { ...base, ...newSettings };
        settingsRef.current = merged;
        storage.saveLocalSettings(merged, user?.uid);
        const settingsTs = storage.markSettingsDirty(user?.uid);
        if (user) {
          Promise.resolve(storage.saveCloudSettings(merged, user.uid))
            .then((ok) => {
              if (ok) storage.clearSettingsDirty(user.uid, settingsTs);
            })
            .catch(console.error);
        }
        return merged;
      });

      // Synchronize accentColor with homeConfig so the entire app matches
      if (newSettings.accentColor) {
        setHomeConfig((prevHome) => {
          const updatedHome = { ...prevHome, accentColor: newSettings.accentColor as any };
          saveHomeConfig(updatedHome, user?.uid);
          if (user) {
            storage.saveCloudHomeConfig(updatedHome, user.uid).catch(console.error);
          }
          return updatedHome;
        });
      }
    },
    [user]
  );

  const handleUpdateReaderSettings = useCallback(
    (patch: Partial<ReaderSettings>) => {
      setReaderSettings((prev) => {
        const merged = { ...prev, ...patch };
        storage.saveLocalReaderSettings(merged, user?.uid);
        if (user) {
          storage.saveCloudReaderSettings(merged, user.uid).catch(console.error);
        }
        return merged;
      });
    },
    [user]
  );

  // Add words (shared wordBatch helper: dedupe, clamping, ID-collision regen #1, #7)
  const handleAddWords = useCallback(
    (newWordItems: Partial<Word>[]) => {
      const currentWords = wordsRef.current;
      const { created, newUniqueTerms } = prepareWordsToAdd(newWordItems, currentWords, Date.now());

      if (created.length === 0) {
        showToast(translate(settingsRef.current.lang, 'toast.words_added', { count: 0 }));
        return;
      }

      const updated = [...created, ...currentWords];
      wordsRef.current = updated;
      setWords(updated);
      storage.saveLocalWords(updated, user?.uid);
      storage.syncWordMetaFromWords(created, user?.uid);
      const createdIds = created.map((w) => w.id);
      const dirtyTs = storage.markWordsDirty(createdIds, user?.uid);
      if (newUniqueTerms.size > 0) {
        recordActivity('added', newUniqueTerms.size);
      }
      showToast(translate(settingsRef.current.lang, 'toast.words_added', { count: created.length }));

      if (user) {
        storage.upsertCloudWords(created, user.uid)
          .then((ok) => {
            if (ok) storage.clearDirtyWords(createdIds, user.uid, dirtyTs);
          })
          .catch(console.error);
      }
    },
    [user, recordActivity, showToast]
  );

  // Toggle favorite star for a word term (stored in user-scoped local sidecar for Firestore hasOnly safety)
  const handleToggleStarTerm = useCallback(
    (term: string) => {
      const clean = (term || '').trim().toLowerCase();
      if (!clean) return;
      const currentWords = wordsRef.current;
      const currentlyStarred = currentWords.some(
        (w) => (w.term || '').trim().toLowerCase() === clean && Boolean(w.isStarred)
      );
      const nextStarred = !currentlyStarred;
      const updated = currentWords.map((w) => {
        if ((w.term || '').trim().toLowerCase() === clean) {
          if (nextStarred) {
            return { ...w, isStarred: true };
          }
          const copy = { ...w };
          delete copy.isStarred;
          return copy;
        }
        return w;
      });
      wordsRef.current = updated;
      setWords(updated);
      storage.updateWordMeta(term, { isStarred: nextStarred }, user?.uid);
      storage.saveLocalWords(updated, user?.uid);
      showToast(
        translate(
          settingsRef.current.lang,
          nextStarred ? 'toast.word_starred' : 'toast.word_unstarred',
          { term }
        )
      );
    },
    [user, showToast]
  );

  // Listen for words synced from VocabMin Companion Chrome Extension (strict origin check #16)
  useEffect(() => {
    const handleExtensionMessage = (event: MessageEvent) => {
      if (
        event.source !== window ||
        !event.origin ||
        event.origin === 'null' ||
        event.origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.source !== 'VOCABMIN_EXTENSION') return;

      if (event.data.action === 'VOCABMIN_NEW_WORD_ADDED') {
        const sanitized = sanitizeExtensionWordPayload(event.data.payload);
        if (!sanitized) {
          showToast(translate(settingsRef.current.lang, 'toast.ext_invalid_one'));
          return;
        }
        handleAddWords([sanitized]);
        showToast(translate(settingsRef.current.lang, 'toast.ext_added_one', { term: sanitized.term || '' }));
      } else if (
        event.data.action === 'VOCABMIN_SYNC_WORDS_BULK' &&
        Array.isArray(event.data.payload)
      ) {
        const rawSlice = event.data.payload.slice(0, 500);
        const safePayload: Partial<Word>[] = [];
        let skippedInvalid = 0;
        for (const item of rawSlice) {
          const sanitized = sanitizeExtensionWordPayload(item);
          if (sanitized) safePayload.push(sanitized);
          else skippedInvalid++;
        }
        if (safePayload.length > 0) {
          handleAddWords(safePayload);
          showToast(
            skippedInvalid > 0
              ? translate(settingsRef.current.lang, 'toast.ext_synced_skipped', {
                  count: safePayload.length,
                  skipped: skippedInvalid
                })
              : translate(settingsRef.current.lang, 'toast.ext_synced', {
                  count: safePayload.length
                })
          );
        } else if (skippedInvalid > 0) {
          showToast(translate(settingsRef.current.lang, 'toast.ext_invalid_bulk', { skipped: skippedInvalid }));
        }
      }
    };
    window.addEventListener('message', handleExtensionMessage);
    return () => window.removeEventListener('message', handleExtensionMessage);
  }, [handleAddWords, showToast]);

  // Single word review update (upsert full Word so missing cloud docs pass firestore.rules #17)
  const handleUpdateWordReview = useCallback(
    (wordId: string, updates: Partial<Word>, skipStatsCount: boolean = false) => {
      const currentWords = wordsRef.current;
      let updatedWord: Word | null = null;
      const updated = currentWords.map((w) => {
        if (w.id === wordId) {
          updatedWord = { ...w, ...updates };
          return updatedWord;
        }
        return w;
      });
      wordsRef.current = updated;
      setWords(updated);
      storage.saveLocalWords(updated, user?.uid);
      const dirtyTs = storage.markWordsDirty([wordId], user?.uid);
      if (user && updatedWord) {
        storage.upsertCloudWords([updatedWord], user.uid)
          .then((ok) => {
            if (ok) storage.clearDirtyWords([wordId], user.uid, dirtyTs);
          })
          .catch(console.error);
      }
      if (!skipStatsCount) {
        recordActivity('reviewed', 1);
      }
    },
    [user, recordActivity]
  );

  // Batch word review updates (upsert full Word objects #17)
  const handleBatchUpdateReview = useCallback(
    (batch: { id: string; data: Partial<Word> }[]) => {
      const currentWords = wordsRef.current;
      const map = new Map(batch.map((b) => [b.id, b.data]));
      const updatedObjects: Word[] = [];
      const updated = currentWords.map((w) => {
        if (map.has(w.id)) {
          const next = { ...w, ...map.get(w.id)! };
          updatedObjects.push(next);
          return next;
        }
        return w;
      });
      wordsRef.current = updated;
      setWords(updated);
      storage.saveLocalWords(updated, user?.uid);
      const ids = updatedObjects.map((w) => w.id);
      const dirtyTs = storage.markWordsDirty(ids, user?.uid);
      if (user && updatedObjects.length > 0) {
        storage.upsertCloudWords(updatedObjects, user.uid)
          .then((ok) => {
            if (ok) storage.clearDirtyWords(ids, user.uid, dirtyTs);
          })
          .catch(console.error);
      }
      recordActivity('reviewed', batch.length);
    },
    [user, recordActivity]
  );

  // Edit word group (update all definitions with same term, strictly preserving existing SRS stats)
  const handleUpdateWordGroup = useCallback(
    (oldTerm: string, updatedList: Partial<Word>[]) => {
      const cleanOldTerm = oldTerm.trim().toLowerCase();
      const currentWords = wordsRef.current;
      const oldEntries = currentWords.filter(
        (w) => w.term.trim().toLowerCase() === cleanOldTerm
      );
      const clean = currentWords.filter(
        (w) => w.term.trim().toLowerCase() !== cleanOldTerm
      );
      const now = Date.now();
      const seenIds = new Set(clean.map((w) => w.id));
      const seenSemanticKeys = new Set(
        clean.map(
          (w) =>
            `${w.term.trim().toLowerCase()}||${(w.pos || '').trim().toLowerCase()}||${w.def
              .trim()
              .toLowerCase()}`
        )
      );

      const newEntries: Word[] = [];
      let skippedDuplicates = 0;
      updatedList.forEach((item, idx) => {
        const matchedOld =
          (item.id && oldEntries.find((o) => o.id === item.id)) ||
          oldEntries.find(
            (o) =>
              o.pos === item.pos &&
              o.def.trim().toLowerCase() === (item.def || '').trim().toLowerCase()
          );

        const nextTerm = (item.term || oldTerm).trim();
        const nextPos = normalizePos(item.pos || matchedOld?.pos);
        const nextDef = (item.def !== undefined ? item.def : matchedOld?.def || '').trim();
        const candidateId =
          item.id || matchedOld?.id || `w-${now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
        const semanticKey = `${nextTerm.toLowerCase()}||${nextPos.toLowerCase()}||${nextDef.toLowerCase()}`;

        // Deduplicate if renamed into an existing term/definition or duplicated in the edit list
        if (seenIds.has(candidateId) || seenSemanticKeys.has(semanticKey)) {
          skippedDuplicates++;
          return;
        }
        seenIds.add(candidateId);
        seenSemanticKeys.add(semanticKey);

        const preservedPhonetic =
          'phonetic' in item
            ? (typeof item.phonetic === 'string' ? item.phonetic.trim() : '') || undefined
            : (matchedOld?.phonetic || '').trim() || undefined;
        const preservedStarred =
          typeof item.isStarred === 'boolean' ? item.isStarred : matchedOld?.isStarred;
        newEntries.push({
          id: candidateId,
          term: nextTerm,
          pos: nextPos,
          def: nextDef,
          defEn: item.defEn !== undefined ? item.defEn : matchedOld?.defEn,
          ex: item.ex !== undefined ? item.ex : matchedOld?.ex || '',
          category:
            item.category !== undefined
              ? normalizeCategory(item.category)
              : normalizeCategory(matchedOld?.category),
          ...(preservedPhonetic ? { phonetic: preservedPhonetic } : {}),
          ...(preservedStarred ? { isStarred: true } : {}),
          level: item.level !== undefined ? item.level : matchedOld?.level ?? 0,
          interval: item.interval || matchedOld?.interval || 1,
          easeFactor: item.easeFactor || matchedOld?.easeFactor || 2.5,
          timestamp: matchedOld?.timestamp || item.timestamp || now,
          lastReview: matchedOld?.lastReview !== undefined ? matchedOld.lastReview : (item.lastReview !== undefined ? item.lastReview : now),
          nextReview: matchedOld?.nextReview || item.nextReview || now + 86400000
        });
      });

      const finalWords = [...newEntries, ...clean];
      wordsRef.current = finalWords;
      setWords(finalWords);
      storage.saveLocalWords(finalWords, user?.uid);
      const newEntryIds = newEntries.map((e) => e.id);
      const newEntryIdSet = new Set(newEntryIds);
      const removedOldIds = oldEntries.map((o) => o.id).filter((id) => !newEntryIdSet.has(id));
      const dirtyTs = storage.markWordsDirty(newEntryIds, user?.uid);
      const deletedTs = removedOldIds.length > 0
        ? storage.markWordsDeleted(removedOldIds, user?.uid)
        : 0;
      if (user) {
        storage.reconcileCloudWordGroup(oldEntries.map((o) => o.id), newEntries, user.uid)
          .then((ok) => {
            if (ok) {
              storage.clearDirtyWords(newEntryIds, user.uid, dirtyTs);
              if (removedOldIds.length > 0) storage.clearDeletedWords(removedOldIds, user.uid, deletedTs);
            }
          })
          .catch(console.error);
      }

      // Sync, clear, & move local word meta on rename/edit (#8, #15)
      const stillHasOldTerm = finalWords.some(
        (w) => w.term.trim().toLowerCase() === cleanOldTerm
      );
      if (!stillHasOldTerm && newEntries[0]?.term) {
        storage.renameWordMeta(oldTerm, newEntries[0].term, user?.uid);
      } else if (!stillHasOldTerm) {
        storage.deleteWordMeta([oldTerm], user?.uid);
      }
      if (newEntries.length > 0) {
        const targetMetaTerm = newEntries[0].term;
        const oldHadStar = oldEntries.some((o) => Boolean(o.isStarred));
        const newHasStar = newEntries.some((e) => Boolean(e.isStarred));
        const oldHadPhonetic = oldEntries.some((o) => Boolean(o.phonetic && o.phonetic.trim()));
        const newHasPhonetic = newEntries.some((e) => Boolean(e.phonetic && e.phonetic.trim()));
        storage.syncWordMetaFromWords(newEntries, user?.uid);
        if (oldHadStar && !newHasStar) {
          storage.updateWordMeta(targetMetaTerm, { isStarred: false }, user?.uid);
        }
        if (oldHadPhonetic && !newHasPhonetic) {
          storage.updateWordMeta(targetMetaTerm, { phonetic: '' }, user?.uid);
        }
      }

      // If oldTerm was renamed completely away, update savedWordTerms in articles
      if (!stillHasOldTerm && articlesRef.current.length > 0) {
        const renamedToTerm = newEntries[0]?.term?.trim();
        let articlesChanged = false;
        const nextArticles = articlesRef.current.map((art) => {
          const existingTerms = art.savedWordTerms || [];
          if (!existingTerms.some((t) => t.trim().toLowerCase() === cleanOldTerm)) {
            return art;
          }
          articlesChanged = true;
          const mapped = existingTerms
            .map((t) => (t.trim().toLowerCase() === cleanOldTerm ? renamedToTerm || '' : t))
            .filter(Boolean);
          const deduped: string[] = [];
          const seenTermLower = new Set<string>();
          mapped.forEach((t) => {
            const lower = t.trim().toLowerCase();
            if (!seenTermLower.has(lower)) {
              seenTermLower.add(lower);
              deduped.push(t);
            }
          });
          return { ...art, savedWordTerms: deduped };
        });
        if (articlesChanged) {
          articlesRef.current = nextArticles;
          setArticles(nextArticles);
          storage.saveLocalArticles(nextArticles, user?.uid);
          if (user) {
            storage.saveCloudArticles(nextArticles, user.uid).catch(console.error);
          }
        }
      }

      showToast(
        skippedDuplicates > 0
          ? translate(settingsRef.current.lang, 'toast.word_updated_deduped', { count: skippedDuplicates })
          : translate(settingsRef.current.lang, 'toast.word_updated')
      );
    },
    [user, showToast]
  );

  // Category Management Handlers (dirty tracking + full-Word upsert + truthful failure toast #3, #5)
  const handleAddCategory = useCallback(
    async (newCat: string) => {
      const clean = newCat.trim();
      if (!clean || clean === '未分類') return;
      const baseSettings = settingsRef.current || settings;
      const currentCats = getAllWordCategories(wordsRef.current, baseSettings);
      if (currentCats.some((c) => c.trim().toLowerCase() === clean.toLowerCase())) return;

      const updated = [...currentCats, clean];
      const nextSettings = { ...baseSettings, customCategories: updated };
      settingsRef.current = nextSettings;
      setSettings(nextSettings);
      storage.saveLocalSettings(nextSettings, user?.uid);
      const settingsTs = storage.markSettingsDirty(user?.uid);
      let cloudOk = true;
      if (user) {
        cloudOk = await storage.saveCloudSettings(nextSettings, user.uid);
        if (cloudOk) storage.clearSettingsDirty(user.uid, settingsTs);
      }
      showToast(
        translate(
          settingsRef.current.lang,
          cloudOk ? 'toast.category_added' : 'toast.category_added_offline',
          { name: clean }
        )
      );
    },
    [settings, user, showToast]
  );

  const handleRenameCategory = useCallback(
    async (oldName: string, newName: string) => {
      const cleanOld = oldName.trim();
      const cleanNew = newName.trim();
      if (!cleanOld || !cleanNew || cleanOld.toLowerCase() === cleanNew.toLowerCase()) return;

      const baseSettings = settingsRef.current || settings;
      const currentCats = getAllWordCategories(wordsRef.current, baseSettings);
      const updatedCats = currentCats.map((c) =>
        c.trim().toLowerCase() === cleanOld.toLowerCase() ? cleanNew : c
      );
      const updatedSettings = { ...baseSettings, customCategories: updatedCats };
      settingsRef.current = updatedSettings;
      setSettings(updatedSettings);
      storage.saveLocalSettings(updatedSettings, user?.uid);

      const currentWords = wordsRef.current;
      const affectedWords: Word[] = [];
      const nextWords = currentWords.map((w) => {
        if (w.category && w.category.trim().toLowerCase() === cleanOld.toLowerCase()) {
          const updatedW = { ...w, category: cleanNew };
          affectedWords.push(updatedW);
          return updatedW;
        }
        return w;
      });

      wordsRef.current = nextWords;
      setWords(nextWords);
      storage.saveLocalWords(nextWords, user?.uid);

      let cloudOk = true;
      if (user) {
        const res = await executeRenameCategory({
          uid: user.uid,
          adapter: syncAdapter,
          oldName: cleanOld,
          newName: cleanNew,
          nextSettings: updatedSettings,
          affectedWords
        });
        cloudOk = res.wordsOk && res.settingsOk;
      } else {
        storage.markSettingsDirty();
        if (affectedWords.length > 0) storage.markWordsDirty(affectedWords.map((w) => w.id));
      }

      showToast(
        cloudOk
          ? translate(settingsRef.current.lang, 'toast.category_renamed', { oldName: cleanOld, newName: cleanNew })
          : translate(settingsRef.current.lang, 'toast.category_renamed_offline', { newName: cleanNew })
      );
    },
    [settings, user, showToast, syncAdapter]
  );

  const handleDeleteCategory = useCallback(
    async (categoryName: string, opts?: { silent?: boolean }) => {
      const clean = categoryName.trim();
      if (!clean) return;

      const baseSettings = settingsRef.current || settings;
      const currentCats = getAllWordCategories(wordsRef.current, baseSettings);
      const updatedCats = currentCats.filter((c) => c.trim().toLowerCase() !== clean.toLowerCase());
      const updatedSettings = { ...baseSettings, customCategories: updatedCats };
      settingsRef.current = updatedSettings;
      setSettings(updatedSettings);
      storage.saveLocalSettings(updatedSettings, user?.uid);

      const currentWords = wordsRef.current;
      const affectedWords: Word[] = [];
      const nextWords = currentWords.map((w) => {
        if (w.category && w.category.trim().toLowerCase() === clean.toLowerCase()) {
          const copy = { ...w };
          delete copy.category;
          affectedWords.push(copy);
          return copy;
        }
        return w;
      });

      wordsRef.current = nextWords;
      setWords(nextWords);
      storage.saveLocalWords(nextWords, user?.uid);

      let cloudOk = true;
      if (user) {
        const res = await executeDeleteCategory({
          uid: user.uid,
          adapter: syncAdapter,
          category: clean,
          nextSettings: updatedSettings,
          affectedWords
        });
        cloudOk = res.wordsOk && res.settingsOk;
      } else {
        storage.markSettingsDirty();
        if (affectedWords.length > 0) storage.markWordsDirty(affectedWords.map((w) => w.id));
      }

      if (!opts?.silent) {
        showToast(
          cloudOk
            ? translate(settingsRef.current.lang, 'toast.category_deleted', { name: clean })
            : translate(settingsRef.current.lang, 'toast.category_deleted_offline', { name: clean })
        );
      }
    },
    [settings, user, showToast, syncAdapter]
  );

  const handleUpdateTermCategory = useCallback(
    async (term: string, newCategory?: string) => {
      const cleanTerm = term.trim().toLowerCase();
      const cleanCat = newCategory?.trim();
      const baseSettings = settingsRef.current || settings;
      const currentCats = getAllWordCategories(wordsRef.current, baseSettings);
      const matchedCat = cleanCat ? currentCats.find((c) => c.trim().toLowerCase() === cleanCat.toLowerCase()) : undefined;
      const finalCat = !cleanCat || cleanCat === '未分類' ? undefined : (matchedCat || cleanCat);

      const currentWords = wordsRef.current;
      const affectedWords: Word[] = [];
      const nextWords = currentWords.map((w) => {
        if (w.term.trim().toLowerCase() === cleanTerm) {
          const copy = { ...w };
          if (finalCat) {
            copy.category = finalCat;
          } else {
            delete copy.category;
          }
          affectedWords.push(copy);
          return copy;
        }
        return w;
      });

      wordsRef.current = nextWords;
      setWords(nextWords);
      storage.saveLocalWords(nextWords, user?.uid);

      let settingsOk = true;
      if (finalCat && !currentCats.some((c) => c.trim().toLowerCase() === finalCat.toLowerCase())) {
        const updatedCats = [...currentCats, finalCat];
        const updatedSettings = { ...baseSettings, customCategories: updatedCats };
        settingsRef.current = updatedSettings;
        setSettings(updatedSettings);
        storage.saveLocalSettings(updatedSettings, user?.uid);
        const settingsTs = storage.markSettingsDirty(user?.uid);
        if (user) {
          settingsOk = await storage.saveCloudSettings(updatedSettings, user.uid);
          if (settingsOk) storage.clearSettingsDirty(user.uid, settingsTs);
        }
      }

      let wordsOk = true;
      if (user) {
        wordsOk = await executeUpdateTermsCategory({
          uid: user.uid,
          adapter: syncAdapter,
          affectedWords,
          newCategory: finalCat,
          terms: [term]
        });
      } else if (affectedWords.length > 0) {
        storage.markWordsDirty(affectedWords.map((w) => w.id));
      }

      const cloudOk = wordsOk && settingsOk;
      showToast(
        finalCat
          ? translate(
              settingsRef.current.lang,
              cloudOk ? 'toast.term_categorized' : 'toast.term_categorized_offline',
              { term, cat: finalCat }
            )
          : translate(
              settingsRef.current.lang,
              cloudOk ? 'toast.term_uncategorized' : 'toast.term_uncategorized_offline',
              { term }
            )
      );
    },
    [settings, user, showToast, syncAdapter]
  );

  const handleBatchUpdateTermsCategory = useCallback(
    async (terms: string[], newCategory?: string): Promise<{ affectedCount: number; category?: string }> => {
      if (!terms.length) return { affectedCount: 0 };
      const termsSet = new Set(terms.map((t) => t.trim().toLowerCase()));
      const cleanCat = newCategory?.trim();
      const baseSettings = settingsRef.current || settings;
      const currentCats = getAllWordCategories(wordsRef.current, baseSettings);
      const matchedCat = cleanCat ? currentCats.find((c) => c.trim().toLowerCase() === cleanCat.toLowerCase()) : undefined;
      const finalCat = !cleanCat || cleanCat === '未分類' ? undefined : (matchedCat || cleanCat);

      const currentWords = wordsRef.current;
      const affectedWords: Word[] = [];
      const affectedTerms: string[] = [];

      const nextWords = currentWords.map((w) => {
        if (termsSet.has(w.term.trim().toLowerCase())) {
          affectedTerms.push(w.term);
          const copy = { ...w };
          if (finalCat) {
            copy.category = finalCat;
          } else {
            delete copy.category;
          }
          affectedWords.push(copy);
          return copy;
        }
        return w;
      });

      wordsRef.current = nextWords;
      setWords(nextWords);
      storage.saveLocalWords(nextWords, user?.uid);

      let settingsOk = true;
      if (finalCat && !currentCats.some((c) => c.trim().toLowerCase() === finalCat.toLowerCase())) {
        const updatedCats = [...currentCats, finalCat];
        const updatedSettings = { ...baseSettings, customCategories: updatedCats };
        settingsRef.current = updatedSettings;
        setSettings(updatedSettings);
        storage.saveLocalSettings(updatedSettings, user?.uid);
        const settingsTs = storage.markSettingsDirty(user?.uid);
        if (user) {
          settingsOk = await storage.saveCloudSettings(updatedSettings, user.uid);
          if (settingsOk) storage.clearSettingsDirty(user.uid, settingsTs);
        }
      }

      let wordsOk = true;
      if (user) {
        wordsOk = await executeUpdateTermsCategory({
          uid: user.uid,
          adapter: syncAdapter,
          affectedWords,
          newCategory: finalCat,
          terms: affectedTerms
        });
      } else if (affectedWords.length > 0) {
        storage.markWordsDirty(affectedWords.map((w) => w.id));
      }

      const uniqueAffected = new Set(affectedTerms.map((t) => t.trim().toLowerCase())).size;
      const cloudOk = wordsOk && settingsOk;
      showToast(
        finalCat
          ? translate(
              settingsRef.current.lang,
              cloudOk ? 'toast.batch_categorized' : 'toast.batch_categorized_offline',
              { count: uniqueAffected, cat: finalCat }
            )
          : translate(
              settingsRef.current.lang,
              cloudOk ? 'toast.batch_uncategorized' : 'toast.batch_uncategorized_offline',
              { count: uniqueAffected }
            )
      );
      return { affectedCount: uniqueAffected, category: finalCat };
    },
    [settings, user, showToast, syncAdapter]
  );

  // Deduplicate words: merge repeated items with same term and pos/def, keeping highest mastery and SRS stats
  const handleDeduplicateWords = useCallback(() => {
    let originalCount = 0;
    let cleanCount = 0;
    const mergedTermsSet = new Set<string>();

    const currentWords = wordsRef.current;
    originalCount = currentWords.length;
    const termMap = new Map<string, Word[]>();

    currentWords.forEach((w) => {
      const key = w.term.trim().toLowerCase();
      if (!termMap.has(key)) termMap.set(key, []);
      termMap.get(key)!.push(w);
    });

    const deduplicated: Word[] = [];

    termMap.forEach((entries) => {
      // Group entries by normalized (pos + def)
      const defMap = new Map<string, Word[]>();
      entries.forEach((e) => {
        const normDef = `${(e.pos || 'n.').trim().toLowerCase()}||${e.def.trim().toLowerCase()}`;
        if (!defMap.has(normDef)) defMap.set(normDef, []);
        defMap.get(normDef)!.push(e);
      });

      if (entries.length > defMap.size) {
        mergedTermsSet.add(entries[0].term);
      }

      defMap.forEach((duplicates) => {
        // If duplicates exist, pick the best stats
        const best = duplicates.reduce((prevBest, cur) => {
          return (cur.level || 0) > (prevBest.level || 0) ? cur : prevBest;
        }, duplicates[0]);

        const maxLevel = Math.max(...duplicates.map((d) => d.level || 0));
        const maxEase = Math.max(...duplicates.map((d) => d.easeFactor || 2.5));
        const maxInterval = Math.max(...duplicates.map((d) => d.interval || 1));
        const maxLastReview = Math.max(...duplicates.map((d) => d.lastReview || 0));
        const minNextReview = Math.min(
          ...duplicates.map((d) => d.nextReview || Date.now() + 86400000)
        );
        // Longest example sentence
        const bestEx =
          duplicates
            .map((d) => d.ex || '')
            .filter(Boolean)
            .sort((a, b) => b.length - a.length)[0] ||
          best.ex ||
          '';

        const bestDefEn = duplicates.find((d) => d.defEn && d.defEn.trim())?.defEn || best.defEn;
        const bestCategory = duplicates.find((d) => d.category && d.category.trim())?.category || best.category;
        const bestPhonetic = duplicates.find((d) => d.phonetic && d.phonetic.trim())?.phonetic || best.phonetic;
        const anyStarred = duplicates.some((d) => Boolean(d.isStarred));
        const earliestTimestamp = Math.min(...duplicates.map((d) => d.timestamp || Date.now()));

        deduplicated.push({
          ...best,
          defEn: bestDefEn,
          ...(bestCategory ? { category: bestCategory } : {}),
          ...(bestPhonetic ? { phonetic: bestPhonetic } : {}),
          ...(anyStarred ? { isStarred: true } : {}),
          level: maxLevel,
          easeFactor: maxEase,
          interval: maxInterval,
          timestamp: earliestTimestamp,
          lastReview: maxLastReview,
          nextReview: minNextReview,
          ex: bestEx
        });
      });
    });

    cleanCount = deduplicated.length;
    const survivingIds = new Set(deduplicated.map((w) => w.id));
    const removedDupIds = wordsRef.current.map((w) => w.id).filter((id) => !survivingIds.has(id));
    wordsRef.current = deduplicated;
    setWords(deduplicated);
    storage.saveLocalWords(deduplicated, user?.uid);
    const mergedIds = deduplicated.map((w) => w.id);
    if (removedDupIds.length > 0) {
      const dirtyTs = storage.markWordsDirty(mergedIds, user?.uid);
      const deletedTs = storage.markWordsDeleted(removedDupIds, user?.uid);
      if (user) {
        storage.upsertCloudWords(deduplicated, user.uid)
          .then((ok) => {
            if (ok) storage.clearDirtyWords(mergedIds, user.uid, dirtyTs);
          })
          .catch(console.error);
        storage.deleteCloudWordsByIds(removedDupIds, user.uid)
          .then((ok) => {
            if (ok) storage.clearDeletedWords(removedDupIds, user.uid, deletedTs);
          })
          .catch(console.error);
      }
    }

    const removedCount = originalCount - cleanCount;
    showToast(
      removedCount > 0
        ? translate(settingsRef.current.lang, 'toast.dedupe_removed', { count: removedCount })
        : translate(settingsRef.current.lang, 'toast.dedupe_clean')
    );
    return {
      originalCount,
      cleanCount,
      removedCount,
      mergedTerms: Array.from(mergedTermsSet)
    };
  }, [user, showToast]);

  // Clear all words
  const pruneArticlesSavedTerms = useCallback(
    (removedTermsLower: Set<string> | null) => {
      const currentArticles = articlesRef.current;
      if (!currentArticles.length) return;
      let anyChanged = false;
      const nextArticles = currentArticles.map((art) => {
        const existing = art.savedWordTerms || [];
        if (!existing.length) return art;
        const filtered = removedTermsLower
          ? existing.filter((t) => !removedTermsLower.has(t.trim().toLowerCase()))
          : [];
        if (filtered.length !== existing.length) {
          anyChanged = true;
          return { ...art, savedWordTerms: filtered };
        }
        return art;
      });
      if (anyChanged) {
        articlesRef.current = nextArticles;
        setArticles(nextArticles);
        storage.saveLocalArticles(nextArticles, user?.uid);
        if (user) {
          storage.saveCloudArticles(nextArticles, user.uid).catch(console.error);
        }
      }
    },
    [user]
  );

  const handleClearAllWords = useCallback(() => {
    const count = wordsRef.current.length;
    wordsRef.current = [];
    setWords([]);
    storage.saveLocalWords([], user?.uid);
    storage.clearWordMeta(user?.uid);
    const clearTs = storage.markPendingClearAll(user?.uid);
    if (user) {
      storage.clearCloudWords(user.uid, { clearBeforeTimestamp: clearTs })
        .then((ok) => {
          if (ok) storage.clearPendingClearAll(user.uid, clearTs);
        })
        .catch((err) => console.error('Cloud clear error:', err));
    }
    pruneArticlesSavedTerms(null);
    showToast(translate(settingsRef.current.lang, 'toast.library_cleared', { count }));
    return count;
  }, [user, showToast, pruneArticlesSavedTerms]);

  // Reset all words mastery to 0 (non-destructive upsertCloudWords #9)
  const handleResetAllMastery = useCallback(() => {
    const currentWords = wordsRef.current;
    const count = currentWords.length;
    const updated = currentWords.map((w) => ({
      ...w,
      level: 0,
      interval: 1,
      easeFactor: 2.5,
      lastReview: 0,
      nextReview: Date.now()
    }));
    wordsRef.current = updated;
    setWords(updated);
    storage.saveLocalWords(updated, user?.uid);
    const ids = updated.map((w) => w.id);
    const dirtyTs = storage.markWordsDirty(ids, user?.uid);
    if (user) {
      storage.upsertCloudWords(updated, user.uid)
        .then((ok) => {
          if (ok) storage.clearDirtyWords(ids, user.uid, dirtyTs);
        })
        .catch((err) => console.error('Cloud reset error:', err));
    }
    showToast(translate(settingsRef.current.lang, 'toast.mastery_reset', { count }));
    return count;
  }, [user, showToast]);

  // Delete word group (tombstone cleared only on cloud success #2)
  const handleDeleteWordGroup = useCallback(
    (term: string, skipConfirm?: boolean) => {
      const executeDelete = () => {
        const clean = term.trim().toLowerCase();
        const currentWords = wordsRef.current;
        const removedIds = currentWords
          .filter((w) => w.term.trim().toLowerCase() === clean)
          .map((w) => w.id);
        const updated = currentWords.filter(
          (w) => w.term.trim().toLowerCase() !== clean
        );
        wordsRef.current = updated;
        setWords(updated);
        storage.saveLocalWords(updated, user?.uid);
        storage.deleteWordMeta([clean], user?.uid);
        const deletedTs = storage.markWordsDeleted(removedIds, user?.uid);
        if (user && removedIds.length > 0) {
          // M-A3: Delete exact doc IDs (never scan-delete another device's different entry sharing the same term)
          storage.deleteCloudWordsByIds(removedIds, user.uid)
            .then((ok) => {
              if (ok) storage.clearDeletedWords(removedIds, user.uid, deletedTs);
            })
            .catch((err) => console.error('Cloud delete ids error:', err));
        }
        pruneArticlesSavedTerms(new Set([clean]));
        setConfirmConfig((c) => ({ ...c, isOpen: false }));
        showToast(translate(settingsRef.current.lang, 'toast.word_deleted', { term }));
      };

      if (skipConfirm) {
        executeDelete();
        return;
      }

      setConfirmConfig({
        isOpen: true,
        title: translate(settingsRef.current.lang, 'confirm.delete_word_title'),
        message: translate(settingsRef.current.lang, 'confirm.delete_word_msg', { term }),
        type: 'danger',
        confirmText: translate(settingsRef.current.lang, 'common.delete'),
        onConfirm: executeDelete
      });
    },
    [user, showToast, pruneArticlesSavedTerms]
  );

  // Batch delete multiple word groups (tombstone cleared only on cloud success #2)
  const handleBatchDeleteWordGroups = useCallback(
    (terms: string[], onConfirmed?: () => void) => {
      const cleanList = Array.from(
        new Set(terms.map((t) => (t || '').trim()).filter(Boolean))
      );
      if (cleanList.length === 0) return;

      const executeBatchDelete = () => {
        const lowerSet = new Set(cleanList.map((t) => t.toLowerCase()));
        const currentWords = wordsRef.current;
        const removedIds = currentWords
          .filter((w) => lowerSet.has((w.term || '').trim().toLowerCase()))
          .map((w) => w.id);
        const updated = currentWords.filter(
          (w) => !lowerSet.has((w.term || '').trim().toLowerCase())
        );
        wordsRef.current = updated;
        setWords(updated);
        storage.saveLocalWords(updated, user?.uid);
        storage.deleteWordMeta(cleanList, user?.uid);
        const deletedTs = storage.markWordsDeleted(removedIds, user?.uid);
        if (user && removedIds.length > 0) {
          // M-A3: Delete exact doc IDs (never scan-delete another device's different entry sharing the same term)
          storage.deleteCloudWordsByIds(removedIds, user.uid)
            .then((ok) => {
              if (ok) storage.clearDeletedWords(removedIds, user.uid, deletedTs);
            })
            .catch((err) => console.error('Cloud batch delete ids error:', err));
        }
        pruneArticlesSavedTerms(lowerSet);
        setConfirmConfig((c) => ({ ...c, isOpen: false }));
        showToast(translate(settingsRef.current.lang, 'toast.words_deleted', { count: cleanList.length }));
        onConfirmed?.();
      };

      setConfirmConfig({
        isOpen: true,
        title: translate(settingsRef.current.lang, 'confirm.delete_batch_title'),
        message: translate(settingsRef.current.lang, 'confirm.delete_batch_msg', { count: cleanList.length }),
        type: 'danger',
        confirmText: `${translate(settingsRef.current.lang, 'common.delete')} (${cleanList.length})`,
        onConfirm: executeBatchDelete
      });
    },
    [user, showToast, pruneArticlesSavedTerms]
  );

  // Delete a single definition of a word without affecting other definitions (tombstone #2)
  const handleDeleteSingleWord = useCallback(
    (wordId: string, term: string, defSnippet?: string) => {
      setConfirmConfig({
        isOpen: true,
        title: translate(settingsRef.current.lang, 'confirm.delete_def_title'),
        message: translate(settingsRef.current.lang, 'confirm.delete_def_msg', { term }),
        type: 'danger',
        confirmText: translate(settingsRef.current.lang, 'common.delete'),
        onConfirm: () => {
          const currentWords = wordsRef.current;
          const updated = currentWords.filter((w) => w.id !== wordId);
          wordsRef.current = updated;
          setWords(updated);
          storage.saveLocalWords(updated, user?.uid);
          const deletedTs = storage.markWordsDeleted([wordId], user?.uid);
          if (user) {
            storage.deleteCloudWordById(wordId, user.uid)
              .then((ok) => {
                if (ok) storage.clearDeletedWords([wordId], user.uid, deletedTs);
              })
              .catch((err) => console.error('Cloud delete word error:', err));
          }
          const cleanTerm = term.trim().toLowerCase();
          const stillHasTerm = updated.some((w) => w.term.trim().toLowerCase() === cleanTerm);
          if (!stillHasTerm) {
            storage.deleteWordMeta([cleanTerm], user?.uid);
            pruneArticlesSavedTerms(new Set([cleanTerm]));
          }
          setConfirmConfig((c) => ({ ...c, isOpen: false }));
          showToast(translate(settingsRef.current.lang, 'toast.sense_deleted', { term }));
        }
      });
    },
    [user, showToast, pruneArticlesSavedTerms]
  );

  // Batch standardize words
  const handleBatchStandardizeWords = useCallback(
    (updatedList: Partial<Word>[]) => {
      const currentWords = wordsRef.current;
      const termFreq = new Map<string, number>();
      currentWords.forEach((w) => {
        const k = (w.term || '').trim().toLowerCase();
        if (k) termFreq.set(k, (termFreq.get(k) || 0) + 1);
      });

      const updateById = new Map<string, Partial<Word>>();
      const updateByTermPos = new Map<string, Partial<Word>>();
      const updateByTerm = new Map<string, Partial<Word>>();
      updatedList.forEach((u) => {
        if (u.id) updateById.set(u.id, u);
        const cleanTerm = (u.term || '').trim().toLowerCase();
        if (!cleanTerm) return;
        const normUPos = u.pos ? normalizePos(u.pos).toLowerCase() : '';
        if (normUPos) {
          updateByTermPos.set(`${cleanTerm}||${normUPos}`, u);
        }
        updateByTerm.set(cleanTerm, u);
      });

      const updatedObjects: Word[] = [];
      const merged = currentWords.map((w) => {
        const cleanTerm = (w.term || '').trim().toLowerCase();
        const normWPos = normalizePos(w.pos).toLowerCase();
        const u =
          updateById.get(w.id) ||
          updateByTermPos.get(`${cleanTerm}||${normWPos}`) ||
          (termFreq.get(cleanTerm) === 1 ? updateByTerm.get(cleanTerm) : undefined);

        if (u) {
          const nextPos = u.pos && u.pos.trim() ? normalizePos(u.pos) : w.pos;
          const nextDef = u.def && u.def.trim() ? u.def.trim() : w.def;
          const nextDefEn = u.defEn && u.defEn.trim() ? u.defEn.trim() : w.defEn;
          const nextEx = u.ex && u.ex.trim() ? u.ex.trim() : w.ex;
          const nextWord: Word = {
            ...w,
            pos: nextPos,
            def: nextDef,
            defEn: nextDefEn,
            ex: nextEx
          };
          updatedObjects.push(nextWord);
          return nextWord;
        }
        return w;
      });
      wordsRef.current = merged;
      setWords(merged);
      storage.saveLocalWords(merged, user?.uid);
      if (updatedObjects.length > 0) {
        const ids = updatedObjects.map((w) => w.id);
        const dirtyTs = storage.markWordsDirty(ids, user?.uid);
        if (user) {
          storage.upsertCloudWords(updatedObjects, user.uid)
            .then((ok) => {
              if (ok) storage.clearDirtyWords(ids, user.uid, dirtyTs);
            })
            .catch(console.error);
        }
      }
      showToast(translate(settingsRef.current.lang, 'toast.standardized'));
    },
    [user, showToast]
  );

  // Import / Export
  const handleExportJSON = () => {
    storage.exportJSON(wordsRef.current, dailyStats, settings, articles, homeConfig);
    showToast(translate(settingsRef.current.lang, 'toast.export_done'));
  };

  const handleExportCSV = () => {
    storage.exportCSV(wordsRef.current);
    showToast(translate(settingsRef.current.lang, 'toast.export_done'));
  };

  const handleImportJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        if (!data || (typeof data !== 'object' && !Array.isArray(data))) {
          showToast(translate(settingsRef.current.lang, 'toast.json_invalid'));
          return;
        }

        const now = Date.now();
        const applyImportMeta = (
          res: ReturnType<typeof mergeImportedWords>,
          finalWords: Word[]
        ) => {
          const survivingTerms = new Set(finalWords.map((w) => (w.term || '').trim().toLowerCase()));
          for (const { oldTerm, newTerm } of res.renamedTerms) {
            if (!survivingTerms.has(oldTerm.trim().toLowerCase())) {
              storage.renameWordMeta(oldTerm, newTerm, user?.uid);
            }
          }
          storage.syncWordMetaFromWords(res.touchedWords, user?.uid);
          for (const su of res.starredUpdates) {
            storage.updateWordMeta(su.term, { isStarred: su.isStarred }, user?.uid);
          }
        };

        // Support top-level array export (e.g., Chrome extension backup)
        if (Array.isArray(data)) {
          const res = mergeImportedWords(data, wordsRef.current, now);
          const { merged, importedCount, updatedCount, touchedWords } = res;
          wordsRef.current = merged;
          setWords(merged);
          storage.saveLocalWords(merged, user?.uid);
          applyImportMeta(res, merged);
          const touchedIds = touchedWords.map((w) => w.id);
          const wordsTs = storage.markWordsDirty(touchedIds, user?.uid);
          let cloudOk = true;
          if (user && touchedWords.length > 0) {
            cloudOk = await storage.upsertCloudWords(touchedWords, user.uid);
            if (cloudOk) storage.clearDirtyWords(touchedIds, user.uid, wordsTs);
          }
          const uiLang = settingsRef.current.lang;
          const summary =
            updatedCount > 0
              ? translate(uiLang, 'toast.import_summary_updated', { added: importedCount, updated: updatedCount })
              : translate(uiLang, 'toast.import_summary', { added: importedCount });
          showToast(
            user
              ? translate(uiLang, cloudOk ? 'toast.import_summary_cloud' : 'toast.import_summary_offline', { summary })
              : summary
          );
          return;
        }

        let count = 0;
        let updatedCount = 0;
        let touchedWords: Word[] = [];
        let wordsTs = 0;
        let statsTs = 0;
        let settingsTs = 0;
        let mergedStatsData: DailyStats | null = null;
        let mergedSettingsData: AppSettings | null = null;
        let mergedArticlesData: Article[] | null = null;
        let mergedHomeConfigData: HomeConfig | null = null;
        let mergedReaderSettingsData: any = null;

        const rawWords = Array.isArray(data.vocab_data)
          ? data.vocab_data
          : Array.isArray(data.words)
          ? data.words
          : null;

        if (rawWords) {
          const res = mergeImportedWords(rawWords, wordsRef.current, now);
          count = res.importedCount;
          updatedCount = res.updatedCount;
          touchedWords = res.touchedWords;
          wordsRef.current = res.merged;
          setWords(res.merged);
          storage.saveLocalWords(res.merged, user?.uid);
          applyImportMeta(res, res.merged);
          wordsTs = storage.markWordsDirty(touchedWords.map((w) => w.id), user?.uid);
        }
        if (data.vocab_stats && typeof data.vocab_stats === 'object') {
          const nextStats: DailyStats = mergeDailyStats(dailyStatsRef.current || dailyStats, data.vocab_stats);
          mergedStatsData = nextStats;
          dailyStatsRef.current = nextStats;
          setDailyStats(nextStats);
          storage.saveLocalStats(nextStats, user?.uid);
          statsTs = storage.markStatsDirty(user?.uid);
        }
        if (data.settings && typeof data.settings === 'object') {
          const baseSettings = settingsRef.current || settings;
          const {
            geminiApiKey: importedKey,
            merriamWebsterApiKey: importedMwKey,
            ...restSettings
          } = data.settings;
          const nextSettings: AppSettings = {
            ...baseSettings,
            ...restSettings,
            geminiApiKey: baseSettings.geminiApiKey || importedKey || '',
            merriamWebsterApiKey: baseSettings.merriamWebsterApiKey || importedMwKey || ''
          };
          mergedSettingsData = nextSettings;
          settingsRef.current = nextSettings;
          setSettings(nextSettings);
          storage.saveLocalSettings(nextSettings, user?.uid);
          settingsTs = storage.markSettingsDirty(user?.uid);
        }
        if (Array.isArray(data.articles) && data.articles.length > 0) {
          const { merged: nextArticles, changed: artChanged } = mergeArticleRecords(
            articlesRef.current,
            data.articles,
            undefined
          );
          if (artChanged) {
            mergedArticlesData = nextArticles;
            articlesRef.current = nextArticles;
            setArticles(nextArticles);
            storage.saveLocalArticles(nextArticles, user?.uid);
          }
        }
        if (data.homeConfig && typeof data.homeConfig === 'object') {
          const nextHomeConfig: HomeConfig = { ...homeConfig, ...data.homeConfig };
          mergedHomeConfigData = nextHomeConfig;
          homeConfigRef.current = nextHomeConfig;
          setHomeConfig(nextHomeConfig);
          saveHomeConfig(nextHomeConfig, user?.uid);
        }
        if (data.readerSettings && typeof data.readerSettings === 'object') {
          mergedReaderSettingsData = { ...storage.getLocalReaderSettings(user?.uid), ...data.readerSettings };
          storage.saveLocalReaderSettings(mergedReaderSettingsData, user?.uid);
        }

        let cloudOk = true;
        if (user) {
          const tasks: Promise<boolean>[] = [];
          if (touchedWords.length > 0) {
            const touchedIds = touchedWords.map((w) => w.id);
            tasks.push(
              storage.upsertCloudWords(touchedWords, user.uid).then((ok) => {
                if (ok) storage.clearDirtyWords(touchedIds, user.uid, wordsTs);
                return ok;
              })
            );
          }
          if (mergedStatsData) {
            tasks.push(
              storage.saveCloudStats(mergedStatsData, user.uid).then((ok) => {
                if (ok) storage.clearStatsDirty(user.uid, statsTs);
                return ok;
              })
            );
          }
          if (mergedSettingsData) {
            tasks.push(
              storage.saveCloudSettings(mergedSettingsData, user.uid).then((ok) => {
                if (ok) storage.clearSettingsDirty(user.uid, settingsTs);
                return ok;
              })
            );
          }
          if (mergedArticlesData) {
            tasks.push(storage.saveCloudArticles(mergedArticlesData, user.uid).then(() => true).catch(() => false));
          }
          if (mergedHomeConfigData) {
            tasks.push(storage.saveCloudHomeConfig(mergedHomeConfigData, user.uid).then(() => true).catch(() => false));
          }
          if (mergedReaderSettingsData) {
            tasks.push(storage.saveCloudReaderSettings(mergedReaderSettingsData, user.uid).then(() => true).catch(() => false));
          }
          const results = await Promise.all(tasks);
          cloudOk = results.every(Boolean);
        }

        const uiLang = settingsRef.current.lang;
        const summary =
          updatedCount > 0
            ? translate(uiLang, 'toast.import_summary_updated', { added: count, updated: updatedCount })
            : translate(uiLang, 'toast.import_summary', { added: count });
        showToast(
          user
            ? translate(uiLang, cloudOk ? 'toast.import_summary_cloud' : 'toast.import_summary_offline', { summary })
            : summary
        );
      } catch (err) {
        showToast(translate(settingsRef.current.lang, 'toast.json_parse_error'));
      }
    };
    reader.readAsText(file);
  };

  // Authentication Handlers
  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      await storage.signInWithGoogle();
      showToast(translate(settingsRef.current?.lang || loadDeviceUiPrefs().lang, 'toast.google_login_ok'));
    } catch (e: any) {
      console.error('Google login error details:', e);
      const code = e?.code || '';
      const domain = window.location.hostname;
      const uiLang = settingsRef.current?.lang || loadDeviceUiPrefs().lang;

      if (code === 'auth/unauthorized-domain' || (e?.message && e.message.includes('unauthorized-domain'))) {
        setLoginError(translate(uiLang, 'auth.err_unauthorized_domain', { domain }));
      } else if (code === 'auth/popup-blocked') {
        setLoginError(translate(uiLang, 'auth.err_popup_blocked'));
      } else if (code === 'auth/operation-not-allowed') {
        setLoginError(translate(uiLang, 'auth.err_google_disabled'));
      } else if (code === 'auth/popup-closed-by-user') {
        // User closed the popup, cancel without heavy error
      } else {
        setLoginError(
          translate(uiLang, 'auth.err_login_generic', {
            msg: e?.message || translate(uiLang, 'error.unknown')
          })
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAnonymousLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      await storage.signInAnonymously();
      showToast(translate(settingsRef.current?.lang || loadDeviceUiPrefs().lang, 'toast.guest_login_ok'));
    } catch (e: any) {
      console.error('Anonymous login error details:', e);
      const code = e?.code || '';
      const uiLang = settingsRef.current?.lang || loadDeviceUiPrefs().lang;
      if (code === 'auth/admin-restricted-operation' || code === 'auth/operation-not-allowed') {
        setLoginError(translate(uiLang, 'auth.err_anon_disabled'));
      } else {
        setLoginError(
          translate(uiLang, 'auth.err_guest_generic', {
            msg: e?.message || translate(uiLang, 'auth.err_check_network')
          })
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLinkGoogle = async () => {
    const uiLang = settingsRef.current?.lang || loadDeviceUiPrefs().lang;
    try {
      await storage.linkWithGoogle();
      showToast(translate(uiLang, 'auth.link_success'));
    } catch (e: any) {
      console.error('Link Google error details:', e);
      if (e?.code === 'auth/credential-already-in-use') {
        showToast(translate(uiLang, 'toast.link_in_use'));
      } else {
        showToast(
          translate(uiLang, 'auth.link_failed', {
            msg: e?.message || translate(uiLang, 'auth.err_check_network')
          })
        );
      }
    }
  };

  // Global quick capture shortcuts: Cmd/Ctrl+K or N (outside text inputs)
  useEffect(() => {
    if (!user) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAddModalInitialTerm('');
        setAddModalInitialCategory(undefined);
        setIsAddModalOpen(true);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (isAddModalOpen || isSettingsOpen || editModalWord || detailWordGroup || cambridgeWord) return;
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setAddModalInitialTerm('');
        setAddModalInitialCategory(undefined);
        setIsAddModalOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [user, isAddModalOpen, isSettingsOpen, editModalWord, detailWordGroup, cambridgeWord]);

  const handleLogout = async () => {
    const prevUid = user?.uid;
    try {
      await storage.signOut();
      clearUserUiEphemeral(prevUid);
      const devicePrefs = loadDeviceUiPrefs();
      wordsRef.current = [];
      articlesRef.current = [];
      setUser(null);
      setWords([]);
      setDailyStats({});
      setArticles([]);
      setReaderSettings(DEFAULT_READER_SETTINGS);
      setSettings({
        ...DEFAULT_SETTINGS,
        lang: devicePrefs.lang,
        darkMode: devicePrefs.darkMode
      });
      setHomeConfig(DEFAULT_HOME_CONFIG);
      setCurrentTab('home');
      setIsSettingsOpen(false);
      setCambridgeWord(null);
      setEditModalWord(null);
      setDetailWordGroup(null);
      showToast(translate(devicePrefs.lang, 'auth.logout_success'));
    } catch (e: any) {
      console.error('Logout error:', e);
      showToast(translate(settingsRef.current?.lang || loadDeviceUiPrefs().lang, 'auth.logout_error'));
    }
  };

  const handleManualSync = async () => {
    if (!user) return;
    setIsSyncing(true);
    try {
      const res = await executeManualPush({
        uid: user.uid,
        adapter: syncAdapter,
        words: wordsRef.current,
        stats: dailyStatsRef.current || dailyStats,
        settings: settingsRef.current || settings,
        articles: articlesRef.current,
        homeConfig: homeConfigRef.current || homeConfig
      });
      const uiLang = settingsRef.current.lang;
      if (res.success) {
        showToast(translate(uiLang, 'toast.sync_success', { count: res.wordCount }));
      } else if (res.conflict) {
        showToast(translate(uiLang, 'toast.sync_conflict'));
      } else {
        const msg =
          res.error && !/[\u4e00-\u9fa5]/.test(res.error)
            ? res.error
            : translate(uiLang, 'auth.err_check_network');
        showToast(translate(uiLang, 'toast.sync_failed', { msg }));
      }
    } catch (err: any) {
      const uiLang = settingsRef.current.lang;
      showToast(translate(uiLang, 'toast.sync_error', { msg: err?.message || translate(uiLang, 'error.unknown') }));
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromCloud = async () => {
    if (!user) return;
    setIsSyncing(true);
    try {
      const result = await executeCloudPullReconciliation({
        uid: user.uid,
        adapter: syncAdapter,
        getLocalSnapshot: () => ({
          words: wordsRef.current,
          stats: dailyStatsRef.current || dailyStats,
          settings: settingsRef.current || settings,
          articles: articlesRef.current,
          homeConfig: homeConfigRef.current || homeConfig
        }),
        onApplyLocalState: (state) => {
          wordsRef.current = state.words;
          setWords(state.words);
          dailyStatsRef.current = state.stats;
          setDailyStats(state.stats);
          settingsRef.current = state.settings;
          setSettings(state.settings);
          articlesRef.current = state.articles;
          setArticles(state.articles);
          if (state.homeConfig) {
            homeConfigRef.current = state.homeConfig;
            setHomeConfig(state.homeConfig);
          }
        }
      });
      const uiLang = settingsRef.current.lang;
      if (result.ok) {
        showToast(
          translate(
            uiLang,
            result.cloudError ? 'toast.sync_pull_offline' : 'toast.sync_pull_success',
            { count: result.mergedWords.length }
          )
        );
      } else {
        showToast(translate(uiLang, 'toast.sync_pull_unreachable'));
      }
    } catch (err: any) {
      const uiLang = settingsRef.current.lang;
      showToast(translate(uiLang, 'toast.sync_pull_error', { msg: err?.message || translate(uiLang, 'error.unknown') }));
    } finally {
      setIsSyncing(false);
    }
  };

  const settingsContextValue = useMemo(
    () => ({
      settings,
      homeConfig,
      readerSettings,
      updateSettings: handleUpdateSettings,
      updateHomeConfig: (next: HomeConfig) => {
        homeConfigRef.current = next;
        setHomeConfig(next);
        saveHomeConfig(next, user?.uid);
        if (user) storage.saveCloudHomeConfig(next, user.uid).catch(console.error);
      },
      updateReaderSettings: handleUpdateReaderSettings
    }),
    [settings, homeConfig, readerSettings, handleUpdateSettings, handleUpdateReaderSettings, user]
  );

  // 1. Splash Screen: When verifying authentication on startup
  if (isAuthChecking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-canvas text-ink">
        <img src="/vocabmin-icon.png" alt="VocabMin" className="w-10 h-10 rounded-xl mb-3" />
        <div className="text-sm font-semibold text-ink">VocabMin</div>
        <div className="text-xs text-ink-muted mt-1">
          {translate(settings.lang, 'common.syncing_auth')}
        </div>
      </div>
    );
  }

  // 2. Login Screen: When user is not authenticated
  if (!user) {
    return (
      <I18nProvider lang={settings.lang}>
        <SettingsProvider value={settingsContextValue}>
          <LoginView
            onGoogleLogin={handleGoogleLogin}
            onAnonymousLogin={handleAnonymousLogin}
            isLoggingIn={isLoggingIn}
            loginError={loginError}
            onClearError={() => setLoginError(null)}
            isDarkMode={settings.darkMode}
            onToggleDarkMode={() => handleUpdateSettings({ darkMode: !settings.darkMode })}
            lang={settings.lang}
            onToggleLang={() => handleUpdateSettings({ lang: settings.lang === 'en' ? 'zh' : 'en' })}
          />
        </SettingsProvider>
      </I18nProvider>
    );
  }

  return (
    <I18nProvider lang={settings.lang}>
      <SettingsProvider value={settingsContextValue}>
        <div className="min-h-screen flex flex-col lg:flex-row bg-canvas text-ink transition-colors duration-150">

      {/* Mobile / Tablet Header (< lg) */}
      <div className="lg:hidden sticky top-0 z-40">
        <Header
          currentTab={currentTab}
          setTab={navigateToTab}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenAdd={() => {
            setAddModalInitialTerm('');
            setAddModalInitialCategory(undefined);
            setIsAddModalOpen(true);
          }}
          user={user}
          onLogin={handleGoogleLogin}
          onLogout={handleLogout}
          dueCount={dueWordsCount}
        />
      </div>

      {/* Desktop Persistent Left Sidebar (lg+) */}
      <DesktopSidebar
        currentTab={currentTab}
        setTab={navigateToTab}
        words={words}
        articles={articles}
        dailyStats={dailyStats}
        dailyGoalTarget={homeConfig.dailyGoalTarget ?? 15}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenAdd={(term?: string, category?: string) => {
          setAddModalInitialTerm(typeof term === 'string' ? term : '');
          setAddModalInitialCategory(category);
          setIsAddModalOpen(true);
        }}
        onNavigateToListCategory={(cat) => {
          setSelectedListCategory(cat);
          setInitialListCategory(cat);
          navigateToTab('list');
        }}
        selectedListCategory={selectedListCategory}
        onOpenCategoryManager={() => setIsCatManagerOpen(true)}
        onStudyCategory={(cat) => {
          setInitialStudyCategory(cat);
          navigateToTab('review');
        }}
        user={user}
        onLogin={handleGoogleLogin}
        onLogout={handleLogout}
      />

      {/* Main View Router */}
      <main
        className={`flex-1 min-w-0 w-full overflow-y-auto ${
          currentTab === 'home'
            ? 'px-3.5 sm:px-6 lg:px-8 xl:px-7 py-4 sm:py-5 pb-28 lg:pb-8'
            : currentTab === 'reader'
            ? 'px-2.5 sm:px-6 pt-0 pb-32 lg:pb-6'
            : 'p-2.5 sm:p-6 pb-32 lg:pb-6'
        }`}
      >
        <div
          className={`mx-auto w-full ${
            currentTab === 'home' ? 'max-w-[920px]' : 'max-w-7xl'
          }`}
        >
        <Suspense
          fallback={
            <div className="flex flex-col items-center justify-center min-h-[50vh] py-16 gap-3">
              <div className="w-7 h-7 border-2 border-border-strong border-t-accent rounded-full animate-spin" />
              <span className="text-xs font-medium text-ink-muted">
                {translate(settings.lang, 'common.loading')}
              </span>
            </div>
          }
        >
        {currentTab === 'home' && (
          <HomeView
            words={words}
            articles={articles}
            setTab={navigateToTab}
            onOpenAdd={(term?: string, category?: string) => {
              setAddModalInitialTerm(typeof term === 'string' ? term : '');
              setAddModalInitialCategory(category);
              setIsAddModalOpen(true);
            }}
            onSelectWord={handleOpenWordDetail}
            settings={settings}
            dueWordsCount={dueWordsCount}
            dailyStats={dailyStats}
            onOpenCambridge={(term) => setCambridgeWord(term)}
            user={user}
            onStartAIChat={(prompt) => {
              const clean = prompt.trim();
              if (clean) {
                setInitialAIPrompt({
                  id: `ai-${Date.now()}`,
                  text: clean
                });
              }
              navigateToTab('ai');
            }}
            onSendToDockedAI={(prompt) => {
              const clean = prompt.trim();
              if (clean) {
                setDockedAIPrompt({
                  id: `dock-${Date.now()}`,
                  text: clean
                });
              }
            }}
            onToggleStarTerm={handleToggleStarTerm}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onUpdateSettings={handleUpdateSettings}
            onAddWords={handleAddWords}
            onAddCategory={handleAddCategory}
            homeConfig={homeConfig}
            onUpdateHomeConfig={handleUpdateHomeConfig}
            onStudyCategory={(cat) => {
              setInitialStudyCategory(cat);
              navigateToTab('review');
            }}
            onActiveStudyQuestionChange={setActiveStudyQuestion}
            onRecordQuizActivity={() => recordActivity('quizzes', 1)}
          />
        )}

        {currentTab === 'progress' && (
          <ProgressView
            words={words}
            articles={articles}
            dailyStats={dailyStats}
            customCategories={settings.customCategories ?? []}
            dailyGoalTarget={homeConfig.dailyGoalTarget ?? 15}
            onUpdateDailyGoal={(target) => {
              const updatedHome = { ...homeConfigRef.current, dailyGoalTarget: target };
              homeConfigRef.current = updatedHome;
              setHomeConfig(updatedHome);
              saveHomeConfig(updatedHome, user?.uid);
              if (user) storage.saveCloudHomeConfig(updatedHome, user.uid).catch(console.error);
            }}
            onOpenAdd={() => {
              setAddModalInitialTerm('');
              setAddModalInitialCategory(undefined);
              setIsAddModalOpen(true);
            }}
            onOpenReader={() => navigateToTab('reader')}
            onStudyCategory={(cat) => {
              setInitialStudyCategory(cat);
              navigateToTab('review');
            }}
          />
        )}

        {(currentTab === 'review' || currentTab === 'quiz') && (
          <StudyHubView
            words={words}
            settings={settings}
            initialMode={currentTab === 'quiz' ? 'cloze' : 'choice'}
            initialStudyCategory={initialStudyCategory}
            onClearInitialStudyCategory={() => setInitialStudyCategory(undefined)}
            onUpdateSettings={handleUpdateSettings}
            onUpdateWordReview={handleUpdateWordReview}
            onBatchUpdateReview={handleBatchUpdateReview}
            onFinishReviewSession={() => {}}
            onRecordQuizActivity={(_score) => recordActivity('quizzes', 1)}
            onActiveStudyQuestionChange={setActiveStudyQuestion}
            onBack={() => navigateToTab('home')}
            onOpenAdd={() => {
              setAddModalInitialTerm('');
              setAddModalInitialCategory(undefined);
              setIsAddModalOpen(true);
            }}
            onOpenReader={() => navigateToTab('reader')}
            onNavigateToListCategory={(_cat) => {
              navigateToTab('list');
            }}
            onOpenAI={(prompt) => {
              if (prompt) {
                setInitialAIPrompt({ id: `ai-${Date.now()}`, text: prompt });
              }
              navigateToTab('ai');
            }}
          />
        )}

        {currentTab === 'list' && (
          <WordListView
            words={words}
            settings={settings}
            onOpenAdd={(term?: string, category?: string) => {
              setAddModalInitialTerm(typeof term === 'string' ? term : '');
              setAddModalInitialCategory(category);
              setIsAddModalOpen(true);
            }}
            onEditWord={(w) => setEditModalWord(w)}
            onDeleteGroup={handleDeleteWordGroup}
            onDeleteSingleWord={handleDeleteSingleWord}
            onAddWords={handleAddWords}
            onUpdateWordGroup={handleUpdateWordGroup}
            onUpdateSettings={handleUpdateSettings}
            onOpenCambridge={(term) => setCambridgeWord(term)}
            onUpdateTermCategory={handleUpdateTermCategory}
            onBatchUpdateTermsCategory={handleBatchUpdateTermsCategory}
            onBatchDeleteGroups={handleBatchDeleteWordGroups}
            onToggleStarTerm={handleToggleStarTerm}
            onAddCategory={handleAddCategory}
            onRenameCategory={handleRenameCategory}
            onDeleteCategory={handleDeleteCategory}
            onStudyCategory={(cat) => {
              setInitialStudyCategory(cat);
              setCurrentTab('review');
            }}
            onBatchBarChange={setIsWordListBatchActive}
            onShowToast={showToast}
            initialCategory={initialListCategory}
            onClearInitialCategory={() => setInitialListCategory(undefined)}
            selectedCategory={selectedListCategory}
            onSelectedCategoryChange={setSelectedListCategory}
            onOpenCategoryManager={() => setIsCatManagerOpen(true)}
          />
        )}

        {currentTab === 'reader' && (
          <ArticleReaderView
            userUid={user?.uid}
            words={words}
            articles={articles}
            onArticlesChange={handleArticlesChange}
            onDeleteArticle={handleDeleteArticle}
            onRestoreDefaultArticles={handleRestoreDefaultArticles}
            onAddWords={handleAddWords}
            onOpenCambridge={(term) => setCambridgeWord(term)}
            onBackToHome={() => navigateToTab('home')}
            initialArticleId={activeReaderArticleId}
            onClearInitialArticleId={() => setActiveReaderArticleId(null)}
            onActiveArticleChange={setActiveReaderArticleId}
            appSettings={settings}
            externalReaderSettings={readerSettings}
            onUpdateAppSettings={handleUpdateSettings}
            onGlobalToast={showToast}
            categories={allCategories}
            onAddCategory={handleAddCategory}
            onRequestConfirm={(config) => {
              setConfirmConfig({
                isOpen: true,
                title: config.title,
                message: config.message,
                type: config.type || 'warning',
                confirmText: config.confirmText || translate(settingsRef.current.lang, 'common.confirm'),
                onConfirm: () => {
                  setConfirmConfig((c) => ({ ...c, isOpen: false }));
                  config.onConfirm();
                }
              });
            }}
          />
        )}

        {currentTab === 'ai' && (
          <AIAssistantView
            userUid={user?.uid}
            settings={settings}
            existingWords={words}
            existingArticles={articles}
            dueWordsCount={dueWordsCount}
            dailyStats={dailyStats}
            onAddWords={handleAddWords}
            onUpdateWordGroup={handleUpdateWordGroup}
            onDeleteWordGroup={handleDeleteWordGroup}
            onBatchStandardizeWords={handleBatchStandardizeWords}
            onDeduplicateWords={handleDeduplicateWords}
            onClearAllWords={handleClearAllWords}
            onResetAllMastery={handleResetAllMastery}
            onOpenCambridge={(term) => setCambridgeWord(term)}
            initialPrompt={initialAIPrompt}
            onClearInitialPrompt={() => setInitialAIPrompt(null)}
            onSaveArticle={handleSaveArticle}
            onOpenArticleInReader={handleOpenArticleInReader}
            onClearAllArticles={handleClearAllArticles}
            onDeleteArticle={handleDeleteArticle}
            onNavigateToTab={navigateToTab}
            onUpdateTermCategory={handleUpdateTermCategory}
            onBatchUpdateTermsCategory={handleBatchUpdateTermsCategory}
            onAddCategory={handleAddCategory}
            onRenameCategory={handleRenameCategory}
            onDeleteCategory={handleDeleteCategory}
            onRecordQuizActivity={() => recordActivity('quizzes', 1)}
            onRequestConfirm={(config) => {
              setConfirmConfig({
                isOpen: true,
                title: config.title,
                message: config.message,
                type: config.type || 'warning',
                confirmText: config.confirmText || translate(settingsRef.current.lang, 'common.confirm'),
                onConfirm: () => {
                  setConfirmConfig((c) => ({ ...c, isOpen: false }));
                  config.onConfirm();
                }
              });
            }}
          />
        )}
        </Suspense>
        </div>
      </main>

      {/* Desktop Home Persistent Right AI Tutor Panel (xl+) */}
      {currentTab === 'home' && (
        <aside
          aria-label={translate(settings.lang, 'ai.title')}
          className="hidden xl:flex flex-col w-[328px] 2xl:w-[356px] shrink-0 h-screen sticky top-0"
        >
          <AITutorPanel
            mode="docked"
            userUid={user?.uid}
            currentTab={currentTab}
            words={words}
            articles={articles}
            dueWordsCount={dueWordsCount}
            dailyStats={dailyStats}
            activeReaderArticleId={activeReaderArticleId}
            activeStudyQuestion={activeStudyQuestion}
            activeInspectedWord={null}
            onAddWords={handleAddWords}
            onNavigateToTab={navigateToTab}
            onOpenAdd={() => {
              setAddModalInitialTerm('');
              setAddModalInitialCategory(undefined);
              setIsAddModalOpen(true);
            }}
            externalPrompt={dockedAIPrompt}
            onClearExternalPrompt={() => setDockedAIPrompt(null)}
            settings={settings}
          />
        </aside>
      )}

      {/* Floating Contextual AI Assistant Orb & Drawer */}
      {!(isAddModalOpen || isSettingsOpen || editModalWord || currentDetailWordGroup || cambridgeWord || confirmConfig.isOpen || isWordListBatchActive) && (
        <FloatingAIAssistant
          userUid={user?.uid}
          currentTab={currentTab}
          words={words}
          articles={articles}
          dueWordsCount={dueWordsCount}
          dailyStats={dailyStats}
          activeReaderArticleId={activeReaderArticleId}
          activeStudyQuestion={activeStudyQuestion}
          activeInspectedWord={null}
          onAddWords={handleAddWords}
          onNavigateToTab={navigateToTab}
          onOpenAdd={() => {
            setAddModalInitialTerm('');
            setAddModalInitialCategory(undefined);
            setIsAddModalOpen(true);
          }}
          hideDesktopDockedTrigger={currentTab === 'home'}
          settings={settings}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <MobileNav
        currentTab={currentTab}
        setTab={navigateToTab}
        dueCount={dueWordsCount}
      />

      {/* Global Modals (Lazy Loaded on Demand) */}
      <Suspense fallback={null}>
        {isAddModalOpen && (
          <AddWordModal
            isOpen={isAddModalOpen}
            onClose={() => {
              setIsAddModalOpen(false);
              setAddModalInitialTerm('');
              setAddModalInitialCategory(undefined);
            }}
            onAddWords={handleAddWords}
            lang={settings.lang}
            existingWords={words}
            initialTerm={addModalInitialTerm}
            initialCategory={addModalInitialCategory}
            categories={allCategories}
            onAddCategory={handleAddCategory}
            apiKey={settings.geminiApiKey}
            userUid={user?.uid}
          />
        )}

        {editModalWord && (
          <EditWordModal
            isOpen={!!editModalWord}
            onClose={() => setEditModalWord(null)}
            word={editModalWord}
            allWords={words}
            onUpdateGroup={handleUpdateWordGroup}
            lang={settings.lang}
            categories={allCategories}
            onAddCategory={handleAddCategory}
            apiKey={settings.geminiApiKey}
          />
        )}

        {currentDetailWordGroup && (
          <WordDetailModal
            group={currentDetailWordGroup}
            isOpen={!!currentDetailWordGroup}
            onClose={() => setDetailWordGroup(null)}
            settings={settings}
            allWords={words}
            categories={allCategories}
            onAddCategory={handleAddCategory}
            onUpdateTermCategory={handleUpdateTermCategory}
            onEditWord={(w) => {
              setDetailWordGroup(null);
              setEditModalWord(w);
            }}
            onDeleteGroup={handleDeleteWordGroup}
            onDeleteSingleWord={handleDeleteSingleWord}
            onAddWords={handleAddWords}
            onUpdateWordGroup={handleUpdateWordGroup}
            onToggleStarTerm={handleToggleStarTerm}
            onOpenCambridge={(term) => setCambridgeWord(term)}
          />
        )}

        {isSettingsOpen && (
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            dailyGoalTarget={homeConfig.dailyGoalTarget ?? 15}
            onUpdateDailyGoal={(target) => {
              const updatedHome = { ...homeConfigRef.current, dailyGoalTarget: target };
              homeConfigRef.current = updatedHome;
              setHomeConfig(updatedHome);
              saveHomeConfig(updatedHome, user?.uid);
              if (user) storage.saveCloudHomeConfig(updatedHome, user.uid).catch(console.error);
            }}
            user={user}
            onLogin={handleGoogleLogin}
            onLogout={handleLogout}
            onLinkGoogle={handleLinkGoogle}
            onRestoreDefaultArticles={handleRestoreDefaultArticles}
            missingDefaultArticlesCount={missingDefaultArticlesCount}
            onSyncCloud={handleManualSync}
            onPullCloud={handlePullFromCloud}
            onExportJSON={handleExportJSON}
            onExportCSV={handleExportCSV}
            onImportJSON={handleImportJSON}
            wordsCount={words.length}
            isSyncing={isSyncing}
          />
        )}

        {cambridgeWord && (
          <CambridgeModal
            word={cambridgeWord || ''}
            isOpen={!!cambridgeWord}
            onClose={() => setCambridgeWord(null)}
            lang={settings.cambridgeLang ?? 'en'}
          />
        )}

        {isCatManagerOpen && (
          <CategoryManagerModal
            isOpen={isCatManagerOpen}
            onClose={() => setIsCatManagerOpen(false)}
            categories={settings.customCategories ?? []}
            words={words}
            onAddCategory={handleAddCategory}
            onRenameCategory={handleRenameCategory}
            onDeleteCategory={handleDeleteCategory}
            onMergeCategory={async (source, target) => {
              const { movedTerms } = await executeSafeCategoryMerge({
                sourceCategory: source,
                targetCategory: target,
                words: wordsRef.current,
                onBatchUpdateTermsCategory: handleBatchUpdateTermsCategory,
                onDeleteCategory: handleDeleteCategory
              });
              if (selectedListCategory === source) setSelectedListCategory(target);
              showToast(
                translate(settingsRef.current.lang, 'toast.category_merged', {
                  from: source,
                  to: target,
                  count: movedTerms.length
                })
              );
            }}
          />
        )}
      </Suspense>

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        type={confirmConfig.type}
        confirmText={confirmConfig.confirmText}
        onConfirm={confirmConfig.onConfirm}
        onCancel={() => setConfirmConfig((c) => ({ ...c, isOpen: false }))}
      />

      {/* Toast Notification (single global toast) */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 lg:top-auto lg:left-auto lg:translate-x-0 lg:bottom-24 lg:right-6 z-[85] max-w-[92vw] sm:max-w-md bg-surface-elevated border border-border-strong text-ink px-4 py-2.5 rounded-lg text-xs sm:text-sm font-medium flex items-center gap-2 animate-enter pointer-events-none"
          style={{ boxShadow: 'var(--vm-shadow-menu)' }}
        >
          <span className="truncate">{toastMsg}</span>
        </div>
      )}
        </div>
      </SettingsProvider>
    </I18nProvider>
  );
}
