import { Word, DailyStats, AppSettings, POS, Article, ReaderSettings, SentenceAnalysisData, WordAnalysisData, CloudSyncResult } from '../types';
import { DEFAULT_ARTICLES } from '../utils/defaultArticles';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  writeBatch,
  deleteField
} from 'firebase/firestore';
import {
  getAuth,
  signInWithPopup,
  signInAnonymously,
  linkWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';

const STORAGE_KEYS = {
  WORDS: 'vocabmin_words_v3',
  STATS: 'vocabmin_stats_v3',
  SETTINGS: 'vocabmin_settings_v3',
  ARTICLES: 'vocabmin_articles_v1',
  READER_SETTINGS: 'vocabmin_reader_settings_v1',
  SENTENCE_ANALYSES: 'vocabmin_sentence_analyses_v1',
  WORD_ANALYSES: 'vocabmin_word_analyses_v1'
};

export function getLocalDateString(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 'lg',
  fontFamily: 'serif',
  lineSpacing: 'relaxed',
  showBilingual: false,
  highlightSavedWords: true,
  showSentenceAudio: true,
  showSentenceGrammar: true,
  showParagraphControls: true,
  cleanReadingMode: false,
  speechRate: 1.0,
  hideLookupTip: false
};

export const DEFAULT_CATEGORIES: string[] = [
  '日常實用',
  '商務職場',
  '多益 TOEIC',
  '托福 TOEFL',
  '學術寫作',
  '科技潮流'
];

export const DEFAULT_SETTINGS: AppSettings = {
  darkMode: false,
  lang: 'zh',
  themeStyle: 'glass',
  listViewMode: 'grid',
  basicMode: true,
  reviewLimit: 30,
  showTimerInReview: true,
  showFeedbackInReview: true,
  cambridgeLang: 'en',
  autoAILookup: false,
  accentColor: 'indigo',
  fontSize: 'normal',
  appNickname: 'VocabMin',
  geminiApiKey: '',
  merriamWebsterApiKey: '',
  customCategories: DEFAULT_CATEGORIES
};

// Helper: Get union of all user categories from settings and existing words
export function getAllWordCategories(words: Word[] = [], settings?: AppSettings): string[] {
  const set = new Set<string>();
  const custom = settings?.customCategories && Array.isArray(settings.customCategories)
    ? settings.customCategories
    : DEFAULT_CATEGORIES;

  custom.forEach((c) => {
    if (c && c.trim() && c.trim() !== '未分類') set.add(c.trim());
  });

  words.forEach((w) => {
    if (w.category && w.category.trim() && w.category.trim() !== '未分類') {
      set.add(w.category.trim());
    }
  });

  return Array.from(set);
}

// Initialize Firebase with fallback tolerance
let firebaseAuth: any = null;
let firestoreDb: any = null;
let googleProvider: any = null;

try {
  const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyBQ7hfoJkvMNRT4qPoSz5CyJ2KisOAYXSA",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "vocabmin-app.firebaseapp.com",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "vocabmin-app",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "vocabmin-app.firebasestorage.app",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "995953552362",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:995953552362:web:2b36cd803765a622bca093",
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-TLX1STZPB3"
  };

  if (firebaseConfig.apiKey) {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    try {
      firestoreDb = initializeFirestore(app, { ignoreUndefinedProperties: true });
    } catch {
      firestoreDb = getFirestore(app);
    }
    firebaseAuth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
  }
} catch (e) {
  console.warn('Firebase initialization skipped or failed:', e);
}

export class StorageService {
  private currentUser: User | null = null;
  private authListeners: ((user: User | null, isReady: boolean) => void)[] = [];
  private isAuthInitialized = false;

  constructor() {
    this.initAuth();
  }

  private initAuth() {
    if (firebaseAuth) {
      onAuthStateChanged(firebaseAuth, (user) => {
        this.currentUser = user;
        this.isAuthInitialized = true;
        this.authListeners.forEach((l) => l(user, true));
      });
    } else {
      this.isAuthInitialized = true;
      this.authListeners.forEach((l) => l(null, true));
    }
  }

  public onAuthChanged(listener: (user: User | null, isReady: boolean) => void): () => void {
    this.authListeners.push(listener);
    if (this.isAuthInitialized) {
      listener(this.currentUser, true);
    }
    return () => {
      this.authListeners = this.authListeners.filter((l) => l !== listener);
    };
  }

  public getCurrentUser(): User | null {
    return this.currentUser || (firebaseAuth ? firebaseAuth.currentUser : null);
  }

  public getResolvedUid(fallbackUid?: string): string | null {
    if (this.currentUser?.uid) return this.currentUser.uid;
    if (firebaseAuth?.currentUser?.uid) {
      this.currentUser = firebaseAuth.currentUser;
      return firebaseAuth.currentUser.uid;
    }
    return fallbackUid || null;
  }

  public async signInWithGoogle(): Promise<User> {
    if (!firebaseAuth || !googleProvider) {
      throw new Error('Firebase Auth 尚未初始化');
    }
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    this.currentUser = result.user;
    return result.user;
  }

  public async signInAnonymously(): Promise<User> {
    if (!firebaseAuth) {
      throw new Error('Firebase Auth 尚未初始化');
    }
    const result = await signInAnonymously(firebaseAuth);
    this.currentUser = result.user;
    return result.user;
  }

  public async linkWithGoogle(): Promise<User> {
    if (!firebaseAuth || !googleProvider) {
      throw new Error('Firebase Auth 尚未初始化');
    }
    if (!this.currentUser) {
      throw new Error('尚未登入任何帳號');
    }
    const result = await linkWithPopup(this.currentUser, googleProvider);
    this.currentUser = result.user;
    return result.user;
  }

  public async signOut(): Promise<void> {
    const uid = this.currentUser?.uid;
    if (firebaseAuth) {
      try {
        await signOut(firebaseAuth);
      } catch (e) {
        console.warn('SignOut warning:', e);
      }
    }
    if (uid) {
      this.clearUserDataForUid(uid);
    }
    this.currentUser = null;
  }

  // Scoped key generators to prevent cross-user data pollution
  private getWordsKey(uid?: string): string {
    const id = uid || this.currentUser?.uid;
    return id ? `vocabmin_words_${id}` : STORAGE_KEYS.WORDS;
  }

  private getStatsKey(uid?: string): string {
    const id = uid || this.currentUser?.uid;
    return id ? `vocabmin_stats_${id}` : STORAGE_KEYS.STATS;
  }

  private getSettingsKey(uid?: string): string {
    const id = uid || this.currentUser?.uid;
    return id ? `vocabmin_settings_${id}` : STORAGE_KEYS.SETTINGS;
  }

  private getArticlesKey(uid?: string): string {
    const id = uid || this.currentUser?.uid;
    return id ? `vocabmin_articles_${id}` : STORAGE_KEYS.ARTICLES;
  }

  private getReaderSettingsKey(uid?: string): string {
    const id = uid || this.currentUser?.uid;
    return id ? `vocabmin_reader_settings_${id}` : STORAGE_KEYS.READER_SETTINGS;
  }

  private getSentenceAnalysesKey(uid?: string): string {
    const id = uid || this.currentUser?.uid || 'guest';
    return `${STORAGE_KEYS.SENTENCE_ANALYSES}_${id}`;
  }

  private getWordAnalysesKey(uid?: string): string {
    const id = uid || this.currentUser?.uid || 'guest';
    return `${STORAGE_KEYS.WORD_ANALYSES}_${id}`;
  }

  // Clear data for a specific user ID
  public clearUserDataForUid(uid: string): void {
    try {
      const keysToRemove: string[] = [];
      const prefix = 'vocabmin_';
      const suffix = `_${uid}`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix) && k.endsWith(suffix)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.error('Failed to clear user data for UID from localStorage:', e);
    }
  }

  // Wipes all user data completely on explicit manual cache purge request
  public clearAllUserData(): void {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('vocabmin_')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.error('Failed to clear user data from localStorage:', e);
    }
  }

  // Local Storage Methods (Isolated by UID)
  public getLocalWords(uid?: string): Word[] {
    try {
      const key = this.getWordsKey(uid);
      const data = localStorage.getItem(key);
      if (data !== null) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
      }
      return [];
    } catch {
      return [];
    }
  }

  public saveLocalWords(words: Word[], uid?: string): void {
    try {
      const key = this.getWordsKey(uid);
      localStorage.setItem(key, JSON.stringify(words));
    } catch (e) {
      console.error('Failed to save words locally:', e);
    }
  }

  public getLocalStats(uid?: string): DailyStats {
    try {
      const key = this.getStatsKey(uid);
      const data = localStorage.getItem(key);
      if (data) return JSON.parse(data);
      const today = getLocalDateString();
      const initial: DailyStats = {
        [today]: { added: 0, reviewed: 0, quizzes: 0 }
      };
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    } catch {
      return {};
    }
  }

  public saveLocalStats(stats: DailyStats, uid?: string): void {
    try {
      const key = this.getStatsKey(uid);
      localStorage.setItem(key, JSON.stringify(stats));
    } catch (e) {
      console.error('Failed to save stats locally:', e);
    }
  }

  public getLocalSettings(uid?: string): AppSettings {
    try {
      const key = this.getSettingsKey(uid);
      const data = localStorage.getItem(key);
      if (data) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(data) };
      }
    } catch {}
    return { ...DEFAULT_SETTINGS };
  }

  public saveLocalSettings(settings: AppSettings, uid?: string): void {
    try {
      const key = this.getSettingsKey(uid);
      localStorage.setItem(key, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings locally:', e);
    }
  }

  // Articles & Reader Storage Methods
  public getLocalArticles(uid?: string): Article[] {
    try {
      const key = this.getArticlesKey(uid);
      const data = localStorage.getItem(key);
      if (data !== null) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
      return DEFAULT_ARTICLES;
    } catch {
      return DEFAULT_ARTICLES;
    }
  }

  public clearAllArticles(uid?: string): void {
    try {
      const key = this.getArticlesKey(uid);
      localStorage.setItem(key, JSON.stringify([]));
    } catch (e) {
      console.error('Failed to clear articles locally:', e);
    }
  }

  public saveLocalArticles(articles: Article[], uid?: string): void {
    try {
      const key = this.getArticlesKey(uid);
      localStorage.setItem(key, JSON.stringify(articles));
    } catch (e) {
      console.error('Failed to save articles locally:', e);
    }
  }

  public saveArticle(article: Article, uid?: string): Article[] {
    const list = this.getLocalArticles(uid);
    const idx = list.findIndex((a) => a.id === article.id);
    let updated: Article[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = article;
    } else {
      updated = [article, ...list];
    }
    this.saveLocalArticles(updated, uid);
    return updated;
  }

  public deleteArticle(id: string, uid?: string): Article[] {
    const list = this.getLocalArticles(uid);
    const updated = list.filter((a) => a.id !== id);
    this.saveLocalArticles(updated, uid);
    return updated;
  }

  public getLocalReaderSettings(uid?: string): ReaderSettings {
    try {
      const key = this.getReaderSettingsKey(uid);
      const data = localStorage.getItem(key);
      if (data) {
        return { ...DEFAULT_READER_SETTINGS, ...JSON.parse(data) };
      }
    } catch {}
    return { ...DEFAULT_READER_SETTINGS };
  }

  public saveLocalReaderSettings(settings: ReaderSettings, uid?: string): void {
    try {
      const key = this.getReaderSettingsKey(uid);
      localStorage.setItem(key, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save reader settings locally:', e);
    }
  }

  private isCorruptSentenceAnalysis(val: unknown): boolean {
    if (!val || typeof val !== 'object') return true;
    const v = val as Record<string, unknown>;
    if (v.isOfflineFallback) return true;
    const translation = typeof v.translation === 'string' ? v.translation.trim() : '';
    const breakdown = typeof v.grammarBreakdown === 'string' ? v.grammarBreakdown.trim() : '';
    if (!translation || !breakdown) return true;
    const combined = `${translation} ${breakdown}`;
    return (
      combined.includes('暫時無法連線至 AI') ||
      combined.includes('分析服務暫時繁忙') ||
      combined.includes('解析暫時無法完成')
    );
  }

  private isValidWordAnalysisDef(termKey: string, def?: string): boolean {
    if (!def || typeof def !== 'string') return false;
    const trimmed = def.trim();
    if (!trimmed) return false;
    const cleanKey = termKey.trim().toLowerCase();
    if (trimmed.toLowerCase() === cleanKey) return false;
    if (/^【[^】]+】$/.test(trimmed)) {
      const inner = trimmed.slice(1, -1).trim().toLowerCase();
      if (inner === cleanKey || /^[a-zA-Z0-9\s'-]+$/.test(inner)) {
        return false;
      }
    }
    return true;
  }

  public getLocalSentenceAnalyses(uid?: string): Record<string, SentenceAnalysisData> {
    try {
      const storageKey = this.getSentenceAnalysesKey(uid);
      const data = localStorage.getItem(storageKey);
      if (data) {
        const parsed = JSON.parse(data);
        const cleaned: Record<string, SentenceAnalysisData> = {};
        let purged = false;
        for (const [key, val] of Object.entries(parsed)) {
          if (!this.isCorruptSentenceAnalysis(val)) {
            cleaned[key] = val as SentenceAnalysisData;
          } else {
            purged = true;
          }
        }
        if (purged) {
          localStorage.setItem(storageKey, JSON.stringify(cleaned));
        }
        return cleaned;
      }
    } catch {}
    return {};
  }

  public saveSentenceAnalysis(sentence: string, analysis: SentenceAnalysisData, uid?: string): void {
    try {
      if (this.isCorruptSentenceAnalysis(analysis)) {
        return;
      }
      const storageKey = this.getSentenceAnalysesKey(uid);
      const all = this.getLocalSentenceAnalyses(uid);
      const cleanKey = sentence.trim().toLowerCase();
      all[cleanKey] = {
        ...analysis,
        cachedAt: Date.now()
      };
      const entries = Object.entries(all);
      const bounded = entries.length > 300
        ? Object.fromEntries(
            entries
              .sort((a, b) => ((b[1] as any)?.cachedAt || 0) - ((a[1] as any)?.cachedAt || 0))
              .slice(0, 300)
          )
        : all;
      localStorage.setItem(storageKey, JSON.stringify(bounded));
    } catch (e) {
      console.error('Failed to save sentence analysis locally:', e);
    }
  }

  public getLocalWordAnalyses(uid?: string): Record<string, WordAnalysisData> {
    try {
      const storageKey = this.getWordAnalysesKey(uid);
      const data = localStorage.getItem(storageKey);
      if (data) {
        const parsed = JSON.parse(data);
        const cleaned: Record<string, WordAnalysisData> = {};
        let purged = false;
        for (const [key, val] of Object.entries(parsed)) {
          const v = val as WordAnalysisData;
          // Purge corrupt cache entries where Chinese definition is empty, placeholder, or just the English term itself
          if (v && this.isValidWordAnalysisDef(key, v.def)) {
            cleaned[key] = v;
          } else {
            purged = true;
          }
        }
        if (purged) {
          localStorage.setItem(storageKey, JSON.stringify(cleaned));
        }
        return cleaned;
      }
    } catch {}
    return {};
  }

  public saveWordAnalysis(term: string, analysis: WordAnalysisData, uid?: string): void {
    try {
      const cleanKey = term.trim().toLowerCase();
      // Never store corrupt entry where Chinese definition is empty, placeholder, or just the English term itself
      if (!this.isValidWordAnalysisDef(cleanKey, analysis.def)) {
        return;
      }
      const storageKey = this.getWordAnalysesKey(uid);
      const all = this.getLocalWordAnalyses(uid);
      all[cleanKey] = {
        ...analysis,
        cachedAt: Date.now()
      };
      const entries = Object.entries(all);
      const bounded = entries.length > 300
        ? Object.fromEntries(
            entries
              .sort((a, b) => ((b[1] as any)?.cachedAt || 0) - ((a[1] as any)?.cachedAt || 0))
              .slice(0, 300)
          )
        : all;
      localStorage.setItem(storageKey, JSON.stringify(bounded));
    } catch (e) {
      console.error('Failed to save word analysis locally:', e);
    }
  }

  // Cloud Synchronization Methods
  public async syncFromCloud(fallbackUid?: string): Promise<{
    words: Word[];
    stats?: DailyStats;
    settings?: AppSettings;
    articles?: Article[];
    homeConfig?: any;
    readerSettings?: ReaderSettings;
    lastSyncedAt?: number;
  } | null> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return null;

    try {
      // 1. Settings (keep geminiApiKey strictly local on this device)
      const localSettings = this.getLocalSettings(uid);
      let cloudSettings: AppSettings | undefined;
      const settingsSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'settings'));
      if (settingsSnap.exists()) {
        const remote = settingsSnap.data() as AppSettings;
        cloudSettings = {
          ...DEFAULT_SETTINGS,
          ...remote,
          geminiApiKey: localSettings.geminiApiKey || remote.geminiApiKey || '',
          merriamWebsterApiKey:
            localSettings.merriamWebsterApiKey || (remote as any).merriamWebsterApiKey || ''
        } as AppSettings;
      } else {
        cloudSettings = localSettings;
        this.saveCloudSettings(localSettings, uid).catch(console.error);
      }

      // 2. Stats
      let cloudStats: DailyStats | undefined;
      const statsSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'stats'));
      if (statsSnap.exists()) {
        cloudStats = statsSnap.data() as DailyStats;
      } else {
        const localStats = this.getLocalStats(uid);
        if (Object.keys(localStats).length > 0) {
          cloudStats = localStats;
          this.saveCloudStats(localStats, uid).catch(console.error);
        }
      }

      // 3. Words - strictly isolated by UID; preserves local words on first-time sync
      const cloudWords: Word[] = [];
      const wordsSnap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      const metaSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'));
      const metaData = metaSnap.data();

      if (!wordsSnap.empty) {
        wordsSnap.forEach((docSnap) => {
          const data = docSnap.data() as Word;
          cloudWords.push({ ...data, id: data.id || docSnap.id });
        });
        cloudWords.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      } else {
        // Cloud words collection is empty: check if local storage has existing words to seed to cloud
        const localKey = this.getWordsKey(uid);
        const localData = localStorage.getItem(localKey);
        if (localData !== null) {
          try {
            const parsed = JSON.parse(localData);
            if (Array.isArray(parsed) && parsed.length > 0) {
              cloudWords.push(...parsed);
              this.saveCloudWordsOnly(parsed, uid).catch(console.error);
            }
          } catch {}
        }
      }
      // 4. Articles
      let cloudArticles: Article[] | undefined;
      const hasArticlesSynced = metaData?.hasArticlesSynced === true;

      const articlesSnap = await getDocs(collection(firestoreDb, 'users', uid, 'articles'));
      if (hasArticlesSynced) {
        // Authoritative from cloud! If empty, the user genuinely has 0 articles.
        cloudArticles = [];
        if (!articlesSnap.empty) {
          articlesSnap.forEach((docSnap) => cloudArticles!.push(docSnap.data() as Article));
        }
      } else {
        // First-time user in cloud: check local storage first before seeding defaults
        const localKey = this.getArticlesKey(uid);
        const localData = localStorage.getItem(localKey);
        let initialArticles: Article[] = DEFAULT_ARTICLES;
        if (localData !== null) {
          try {
            const parsed = JSON.parse(localData);
            if (Array.isArray(parsed)) {
              initialArticles = parsed;
            }
          } catch {}
        }
        cloudArticles = initialArticles;
        // Seed to Firestore in background and mark hasArticlesSynced
        this.saveCloudArticles(initialArticles, uid).catch(console.error);
      }

      // 5. Home Config
      let cloudHomeConfig: any | undefined;
      const homeConfigSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'homeConfig'));
      if (homeConfigSnap.exists()) {
        cloudHomeConfig = homeConfigSnap.data();
      }

      // 6. Reader Settings
      let cloudReaderSettings: ReaderSettings | undefined;
      const readerSettingsSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'readerSettings'));
      if (readerSettingsSnap.exists()) {
        cloudReaderSettings = { ...DEFAULT_READER_SETTINGS, ...readerSettingsSnap.data() } as ReaderSettings;
      }

      return {
        words: cloudWords,
        stats: cloudStats,
        settings: cloudSettings,
        articles: cloudArticles,
        homeConfig: cloudHomeConfig,
        readerSettings: cloudReaderSettings,
        lastSyncedAt: typeof metaData?.lastSyncedAt === 'number' ? metaData.lastSyncedAt : undefined
      };
    } catch (e) {
      console.error('Error syncing from cloud:', e);
      return null;
    }
  }

  public async syncToCloud(
    words: Word[],
    stats: DailyStats,
    settings: AppSettings,
    articles?: Article[],
    homeConfig?: any,
    readerSettings?: ReaderSettings,
    fallbackUid?: string
  ): Promise<CloudSyncResult> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid) {
      return { success: false, wordCount: 0, error: '尚未登入帳號或找不到使用者識別碼 (UID)' };
    }
    if (!firestoreDb) {
      return { success: false, wordCount: 0, error: 'Firebase 雲端資料庫尚未初始化，請檢查網路連線' };
    }

    try {
      // 1. Settings & Stats & Meta (Clean JSON to eliminate undefined values; never upload private API keys)
      const { geminiApiKey: _omitKey, merriamWebsterApiKey: _omitMwKey, ...cloudSafeSettings } = settings;
      const cleanSettings = JSON.parse(JSON.stringify(cloudSafeSettings));
      const cleanStats = JSON.parse(JSON.stringify(stats));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'settings'), { ...cleanSettings, geminiApiKey: deleteField() }, { merge: true });
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'stats'), cleanStats);

      if (homeConfig) {
        const cleanHome = JSON.parse(JSON.stringify(homeConfig));
        await setDoc(doc(firestoreDb, 'users', uid, 'data', 'homeConfig'), cleanHome, { merge: true });
      }
      if (readerSettings) {
        const cleanReader = JSON.parse(JSON.stringify(readerSettings));
        await setDoc(doc(firestoreDb, 'users', uid, 'data', 'readerSettings'), cleanReader, { merge: true });
      }

      // 2. Sanitize and ensure valid non-empty IDs for all words
      const now = Date.now();
      const sanitizedWords: Word[] = words.map((w, idx) => {
        const safeId = (w.id && String(w.id).trim()) || `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
        return {
          ...w,
          id: safeId
        };
      });

      // 3. Words reconciliation: delete obsolete docs, upsert active docs
      const existingWordsSnap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      const activeWordIds = new Set(sanitizedWords.map((w) => w.id));

      const obsoleteWordRefs: any[] = [];
      existingWordsSnap.forEach((docSnap) => {
        if (!activeWordIds.has(docSnap.id)) {
          obsoleteWordRefs.push(docSnap.ref);
        }
      });

      // Batch delete obsolete words
      for (let i = 0; i < obsoleteWordRefs.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = obsoleteWordRefs.slice(i, i + 400);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      // Batch upsert active words
      for (let i = 0; i < sanitizedWords.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = sanitizedWords.slice(i, i + 400);
        chunk.forEach((w) => {
          const cleanWord = JSON.parse(JSON.stringify(w));
          batch.set(doc(firestoreDb, 'users', uid, 'words', w.id), cleanWord, { merge: true });
        });
        await batch.commit();
      }

      // 4. Articles reconciliation (if provided)
      if (articles !== undefined) {
        await this.saveCloudArticles(articles, uid);
      }

      // 5. Update metadata document
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          hasSynced: true,
          wordCount: sanitizedWords.length,
          lastSyncedAt: Date.now()
        },
        { merge: true }
      );

      return {
        success: true,
        wordCount: sanitizedWords.length
      };
    } catch (e: any) {
      console.error('Failed to sync to cloud:', e);
      let userFriendlyMsg = e?.message || '未知錯誤';
      if (e?.code === 'permission-denied' || userFriendlyMsg.includes('Missing or insufficient permissions')) {
        userFriendlyMsg = 'Firebase 權限不足 (Permission Denied)，請至 Firebase 控制台更新 Firestore 規則 (firestore.rules) 允許讀寫 users/{userId}/{document=**}';
      }
      return {
        success: false,
        wordCount: 0,
        error: userFriendlyMsg,
        code: e?.code
      };
    }
  }

  // ==========================================
  // Direct Cloud Database Mutations for Articles
  // ==========================================
  public async clearCloudArticles(fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;

    try {
      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'articles'));
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = docs.slice(i, i + 400);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          hasArticlesSynced: true,
          articleCount: 0,
          articlesLastClearedAt: Date.now()
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to clear cloud articles:', e);
    }
  }

  public async deleteCloudArticle(articleId: string, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;

    try {
      await deleteDoc(doc(firestoreDb, 'users', uid, 'articles', articleId));
      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'articles'));
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          hasArticlesSynced: true,
          articleCount: snap.size,
          lastArticleUpdated: Date.now()
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to delete cloud article:', e);
    }
  }

  public async saveCloudArticle(article: Article, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb || !article?.id) return;

    try {
      const cleanArt = JSON.parse(JSON.stringify(article));
      await setDoc(doc(firestoreDb, 'users', uid, 'articles', article.id), cleanArt, { merge: true });
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          hasArticlesSynced: true,
          lastArticleUpdated: Date.now()
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to save cloud article:', e);
    }
  }

  public async saveCloudArticles(articles: Article[], fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;

    try {
      const existingArticlesSnap = await getDocs(collection(firestoreDb, 'users', uid, 'articles'));
      const activeArticleIds = new Set(articles.map((a) => a.id));

      const obsoleteRefs: any[] = [];
      existingArticlesSnap.forEach((docSnap) => {
        if (!activeArticleIds.has(docSnap.id)) {
          obsoleteRefs.push(docSnap.ref);
        }
      });

      for (let i = 0; i < obsoleteRefs.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = obsoleteRefs.slice(i, i + 400);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      for (let i = 0; i < articles.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = articles.slice(i, i + 400);
        chunk.forEach((a) => {
          const cleanArt = JSON.parse(JSON.stringify(a));
          batch.set(doc(firestoreDb, 'users', uid, 'articles', a.id), cleanArt, { merge: true });
        });
        await batch.commit();
      }

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          hasArticlesSynced: true,
          articleCount: articles.length,
          lastArticleUpdated: Date.now()
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to save cloud articles:', e);
    }
  }

  // Direct Cloud Database Mutations (Immediate Firestore Execution)
  public async clearCloudWords(fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;

    try {
      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = docs.slice(i, i + 400);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'), {
        hasSynced: true,
        wordCount: 0,
        lastClearedAt: Date.now()
      }, { merge: true });
    } catch (e) {
      console.error('Failed to clear cloud words:', e);
    }
  }

  public async deleteCloudWordsByTerm(term: string, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    const clean = term.trim().toLowerCase();

    try {
      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      const toDelete: any[] = [];
      snap.forEach((d) => {
        const data = d.data() as Word;
        if (data.term && data.term.trim().toLowerCase() === clean) {
          toDelete.push(d.ref);
        }
      });
      for (let i = 0; i < toDelete.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = toDelete.slice(i, i + 400);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          wordCount: Math.max(0, snap.size - toDelete.length),
          lastSyncedAt: Date.now()
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to delete cloud words by term:', e);
    }
  }

  public async deleteCloudWordById(wordId: string, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      await deleteDoc(doc(firestoreDb, 'users', uid, 'words', wordId));
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to delete cloud word by id:', e);
    }
  }

  public async updateCloudWord(wordId: string, updates: Partial<Word>, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      const cleanUpdates = JSON.parse(JSON.stringify(updates));
      await setDoc(doc(firestoreDb, 'users', uid, 'words', wordId), cleanUpdates, { merge: true });
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to update cloud word:', e);
    }
  }

  public async batchUpdateCloudWords(batch: { id: string; data: Partial<Word> }[], fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb || !batch.length) return;
    try {
      for (let i = 0; i < batch.length; i += 400) {
        const b = writeBatch(firestoreDb);
        const chunk = batch.slice(i, i + 400);
        chunk.forEach(({ id, data }) => {
          const clean = JSON.parse(JSON.stringify(data));
          b.set(doc(firestoreDb, 'users', uid, 'words', id), clean, { merge: true });
        });
        await b.commit();
      }
    } catch (e) {
      console.error('Failed to batch update cloud words:', e);
    }
  }

  private cloudSyncQueue: Promise<any> = Promise.resolve();

  public async upsertCloudWords(wordsToUpsert: Word[], fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb || !wordsToUpsert.length) return;
    try {
      const now = Date.now();
      const sanitized = wordsToUpsert.map((w, idx) => ({
        ...w,
        id: (w.id && String(w.id).trim()) || `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`
      }));
      for (let i = 0; i < sanitized.length; i += 400) {
        const b = writeBatch(firestoreDb);
        const chunk = sanitized.slice(i, i + 400);
        chunk.forEach((w) => {
          const clean = JSON.parse(JSON.stringify(w));
          b.set(doc(firestoreDb, 'users', uid, 'words', w.id), clean, { merge: true });
        });
        await b.commit();
      }
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to upsert cloud words:', e);
    }
  }

  public async reconcileCloudWordGroup(oldIds: string[], newEntries: Word[], fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      const now = Date.now();
      const sanitized = newEntries.map((w, idx) => ({
        ...w,
        id: (w.id && String(w.id).trim()) || `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`
      }));
      const newIdSet = new Set(sanitized.map((w) => w.id));
      const idsToDelete = (oldIds || []).filter((id) => id && !newIdSet.has(id));

      const b = writeBatch(firestoreDb);
      idsToDelete.forEach((id) => {
        b.delete(doc(firestoreDb, 'users', uid, 'words', id));
      });
      sanitized.forEach((w) => {
        const clean = JSON.parse(JSON.stringify(w));
        b.set(doc(firestoreDb, 'users', uid, 'words', w.id), clean, { merge: true });
      });
      await b.commit();

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to reconcile cloud word group:', e);
    }
  }

  public async saveCloudWordsOnly(words: Word[], fallbackUid?: string): Promise<CloudSyncResult> {
    const run = async (): Promise<CloudSyncResult> => {
      const uid = this.getResolvedUid(fallbackUid);
      if (!uid) {
        return { success: false, wordCount: 0, error: '尚未登入或找不到使用者識別碼 (UID)' };
      }
      if (!firestoreDb) {
        return { success: false, wordCount: 0, error: 'Firebase 雲端資料庫尚未初始化' };
      }

      try {
        const existingWordsSnap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));

        const now = Date.now();
        const sanitizedWords: Word[] = words.map((w, idx) => {
          const safeId = (w.id && String(w.id).trim()) || `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
          return {
            ...w,
            id: safeId
          };
        });

        const activeWordIds = new Set(sanitizedWords.map((w) => w.id));

        const obsoleteRefs: any[] = [];
        existingWordsSnap.forEach((docSnap) => {
          if (!activeWordIds.has(docSnap.id)) {
            obsoleteRefs.push(docSnap.ref);
          }
        });

        for (let i = 0; i < obsoleteRefs.length; i += 400) {
          const batch = writeBatch(firestoreDb);
          const chunk = obsoleteRefs.slice(i, i + 400);
          chunk.forEach((ref) => batch.delete(ref));
          await batch.commit();
        }

        for (let i = 0; i < sanitizedWords.length; i += 400) {
          const batch = writeBatch(firestoreDb);
          const chunk = sanitizedWords.slice(i, i + 400);
          chunk.forEach((w) => {
            const cleanWord = JSON.parse(JSON.stringify(w));
            batch.set(doc(firestoreDb, 'users', uid, 'words', w.id), cleanWord, { merge: true });
          });
          await batch.commit();
        }

        await setDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'), {
          hasSynced: true,
          wordCount: sanitizedWords.length,
          lastSyncedAt: Date.now()
        }, { merge: true });

        return {
          success: true,
          wordCount: sanitizedWords.length
        };
      } catch (e: any) {
        console.error('Failed to save cloud words only:', e);
        let userFriendlyMsg = e?.message || '未知錯誤';
        if (e?.code === 'permission-denied' || userFriendlyMsg.includes('Missing or insufficient permissions')) {
          userFriendlyMsg = 'Firebase 權限不足 (Permission Denied)，請檢查 Firestore 規則 (firestore.rules)';
        }
        return {
          success: false,
          wordCount: 0,
          error: userFriendlyMsg,
          code: e?.code
        };
      }
    };

    const next = this.cloudSyncQueue.then(run, run);
    this.cloudSyncQueue = next.catch(() => {});
    return next;
  }

  // ==========================================
  // Direct Cloud Database Mutations for Categories
  // ==========================================
  public async deleteCloudCategory(categoryName: string, affectedWordIds?: string[], fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    const cleanCat = categoryName.trim().toLowerCase();

    try {
      // 1. Gather all word documents in Firestore that have this category
      let targetIds = affectedWordIds;
      if (!targetIds || targetIds.length === 0) {
        const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
        targetIds = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data?.category && String(data.category).trim().toLowerCase() === cleanCat) {
            targetIds!.push(d.id);
          }
        });
      }

      // 2. Batch update words in Firestore to delete the category field completely
      if (targetIds && targetIds.length > 0) {
        for (let i = 0; i < targetIds.length; i += 400) {
          const batch = writeBatch(firestoreDb);
          const chunk = targetIds.slice(i, i + 400);
          chunk.forEach((id) => {
            batch.set(
              doc(firestoreDb, 'users', uid, 'words', id),
              { category: deleteField() },
              { merge: true }
            );
          });
          await batch.commit();
        }
      }

      // 3. Update settings document in Firestore to remove category from customCategories
      const settingsRef = doc(firestoreDb, 'users', uid, 'data', 'settings');
      const settingsSnap = await getDoc(settingsRef);
      if (settingsSnap.exists()) {
        const settingsData = settingsSnap.data() as AppSettings;
        const currentCats = settingsData.customCategories || [];
        const updatedCats = currentCats.filter((c) => c.trim().toLowerCase() !== cleanCat);
        await setDoc(settingsRef, { customCategories: updatedCats }, { merge: true });
      }

      // 4. Update sync timestamp
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to delete cloud category directly:', e);
      throw e;
    }
  }

  public async renameCloudCategory(oldName: string, newName: string, affectedWordIds?: string[], fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    const cleanOld = oldName.trim().toLowerCase();
    const cleanNew = newName.trim();

    try {
      let targetIds = affectedWordIds;
      if (!targetIds || targetIds.length === 0) {
        const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
        targetIds = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data?.category && String(data.category).trim().toLowerCase() === cleanOld) {
            targetIds!.push(d.id);
          }
        });
      }

      if (targetIds && targetIds.length > 0) {
        for (let i = 0; i < targetIds.length; i += 400) {
          const batch = writeBatch(firestoreDb);
          const chunk = targetIds.slice(i, i + 400);
          chunk.forEach((id) => {
            batch.set(
              doc(firestoreDb, 'users', uid, 'words', id),
              { category: cleanNew },
              { merge: true }
            );
          });
          await batch.commit();
        }
      }

      const settingsRef = doc(firestoreDb, 'users', uid, 'data', 'settings');
      const settingsSnap = await getDoc(settingsRef);
      if (settingsSnap.exists()) {
        const settingsData = settingsSnap.data() as AppSettings;
        const currentCats = settingsData.customCategories || [];
        const updatedCats = currentCats.map((c) =>
          c.trim().toLowerCase() === cleanOld ? cleanNew : c
        );
        await setDoc(settingsRef, { customCategories: updatedCats }, { merge: true });
      }

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to rename cloud category directly:', e);
      throw e;
    }
  }

  public async batchUpdateCloudWordsCategory(
    wordIds: string[],
    newCategory?: string,
    terms?: string[],
    fallbackUid?: string
  ): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    const cleanCat = newCategory?.trim();
    const isUncategorized = !cleanCat || cleanCat === '未分類';

    try {
      const targetIdSet = new Set<string>((wordIds || []).filter(Boolean));

      // Also search Firestore by terms to ensure 100% of affected word documents are updated
      if (terms && terms.length > 0) {
        const termsLower = new Set(terms.map((t) => t.trim().toLowerCase()));
        const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
        snap.forEach((d) => {
          const data = d.data() as Word;
          if (data?.term && termsLower.has(data.term.trim().toLowerCase())) {
            targetIdSet.add(d.id);
          }
        });
      }

      const allIds = Array.from(targetIdSet);
      if (allIds.length === 0) return;

      for (let i = 0; i < allIds.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = allIds.slice(i, i + 400);
        chunk.forEach((id) => {
          const docRef = doc(firestoreDb, 'users', uid, 'words', id);
          if (isUncategorized) {
            batch.set(docRef, { category: deleteField() }, { merge: true });
          } else {
            batch.set(docRef, { category: cleanCat }, { merge: true });
          }
        });
        await batch.commit();
      }

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { lastSyncedAt: Date.now() },
        { merge: true }
      );
    } catch (e) {
      console.error('Failed to batch update cloud words category directly:', e);
      throw e;
    }
  }

  public async saveCloudSettings(settings: AppSettings, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      const { geminiApiKey: _omitKey, merriamWebsterApiKey: _omitMwKey, ...cloudSafeSettings } = settings;
      const clean = JSON.parse(JSON.stringify(cloudSafeSettings));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'settings'), { ...clean, geminiApiKey: deleteField() }, { merge: true });
    } catch (e) {
      console.error('Failed to save cloud settings:', e);
    }
  }

  public async saveCloudStats(stats: DailyStats, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      const clean = JSON.parse(JSON.stringify(stats));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'stats'), clean);
    } catch (e) {
      console.error('Failed to save cloud stats:', e);
    }
  }

  public async saveCloudHomeConfig(config: any, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      const clean = JSON.parse(JSON.stringify(config));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'homeConfig'), clean, { merge: true });
    } catch (e) {
      console.error('Failed to save cloud home config:', e);
    }
  }

  public async saveCloudReaderSettings(settings: ReaderSettings, fallbackUid?: string): Promise<void> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return;
    try {
      const clean = JSON.parse(JSON.stringify(settings));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'readerSettings'), clean, { merge: true });
    } catch (e) {
      console.error('Failed to save cloud reader settings:', e);
    }
  }

  // Safe Export JSON without memory leak (strips sensitive geminiApiKey)
  public exportJSON(
    words: Word[],
    stats: DailyStats,
    settings: AppSettings,
    articles?: Article[],
    homeConfig?: any
  ): void {
    const { geminiApiKey: _omitKey, merriamWebsterApiKey: _omitMwKey, ...exportSafeSettings } = settings;
    const backup = {
      vocab_data: words,
      vocab_stats: stats,
      settings: exportSafeSettings,
      articles: articles || [],
      homeConfig: homeConfig || undefined,
      version: '7.2-react',
      exportedAt: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabmin_backup_${getLocalDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Free memory immediately
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Safe Export CSV without memory leak
  public exportCSV(words: Word[]): void {
    const headers = ['Word', 'POS', 'Chinese Definition', 'English Definition', 'Example', 'Level', 'Interval', 'Category'];
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = words.map((w) => [
      escapeCell(w.term || ''),
      escapeCell(w.pos || 'n.'),
      escapeCell(w.def || ''),
      escapeCell(w.defEn || ''),
      escapeCell(w.ex || ''),
      w.level || 0,
      w.interval || 1,
      escapeCell(w.category || '')
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabmin_words_${getLocalDateString()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Bulk parser for JSON, CSV and TSV (Excel paste / Chrome Extension export)
  public parseBulkText(text: string): { added: Word[]; skipped: number; invalid: number } {
    const detectPOS = (str: string): POS => {
      if (!str) return 'n.';
      const clean = str.toLowerCase().replace(/[^a-z]/g, '');
      if (clean === 'n' || clean === 'noun') return 'n.';
      if (clean === 'v' || clean === 'verb') return 'v.';
      if (clean === 'adj' || clean === 'adjective') return 'adj.';
      if (clean === 'adv' || clean === 'adverb') return 'adv.';
      if (clean === 'phr' || clean === 'phrase') return 'phr.';
      return 'other';
    };

    const trimmedAll = text.trim();
    if (trimmedAll.startsWith('[') || trimmedAll.startsWith('{')) {
      try {
        const parsedJson = JSON.parse(trimmedAll);
        const items: any[] | null = Array.isArray(parsedJson)
          ? parsedJson
          : Array.isArray(parsedJson?.vocab_data)
          ? parsedJson.vocab_data
          : Array.isArray(parsedJson?.words)
          ? parsedJson.words
          : null;

        if (items) {
          const addedFromJson: Word[] = [];
          let invalidJson = 0;
          const now = Date.now();
          items.forEach((item, index) => {
            const term = String(item?.term || item?.word || '').trim();
            const def = String(item?.def || item?.meaning || '').trim();
            if (!term || !def) {
              invalidJson++;
              return;
            }
            const levelNum = Math.min(3, Math.max(0, Number(item?.level) || 0));
            const intervalNum = Math.max(1, Number(item?.interval) || 1);
            const rawCat = String(item?.category || '').trim();
            addedFromJson.push({
              id: 'w-' + now + '-' + Math.random().toString(36).substring(2, 7) + '-' + index,
              term,
              pos: detectPOS(String(item?.pos || 'n.')),
              def,
              defEn: String(item?.defEn || '').trim() || undefined,
              ex: String(item?.ex || item?.example || '').trim(),
              category: rawCat && rawCat !== '未分類' ? rawCat : undefined,
              level: levelNum,
              interval: intervalNum,
              easeFactor: Number(item?.easeFactor) || 2.5,
              timestamp: Number(item?.timestamp) || now,
              lastReview: Number(item?.lastReview) || now,
              nextReview: Number(item?.nextReview) || now + intervalNum * 86400000
            });
          });
          return { added: addedFromJson, skipped: 0, invalid: invalidJson };
        }
      } catch {
        // Fall through to CSV/TSV parser if JSON parsing fails
      }
    }

    const lines = text.split(/\r?\n/);
    const result: Word[] = [];
    let skipped = 0;
    let invalid = 0;

    const parseLine = (line: string): string[] => {
      if (line.includes('\t') && !line.includes('","')) {
        return line.split('\t').map((s) => s.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
      }
      const row: string[] = [];
      let current = '';
      let inQuote = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          if (inQuote && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuote = !inQuote;
          }
        } else if (c === ',' && !inQuote) {
          row.push(current.trim());
          current = '';
        } else {
          current += c;
        }
      }
      row.push(current.trim());
      return row;
    };

    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const cols = parseLine(trimmed);
      if (
        index === 0 &&
        (trimmed.toLowerCase().includes('word,pos') ||
          trimmed.toLowerCase().includes('word\tpos') ||
          (cols[0]?.toLowerCase() === 'word' && cols[1]?.toLowerCase() === 'pos'))
      ) {
        return; // skip header
      }

      if (cols.length < 2) {
        invalid++;
        return;
      }

      const term = cols[0];
      let pos: POS = 'n.';
      let def = '';
      let defEn = '';
      let ex = '';
      let level = 0;
      let interval = 1;
      let category: string | undefined;

      if (cols.length >= 6) {
        // Aligns with exportCSV: Word, POS, Chinese Def, English Def, Example, Level, Interval, Category
        pos = detectPOS(cols[1]);
        def = cols[2];
        defEn = cols[3];
        ex = cols[4];
        level = parseInt(cols[5]) || 0;
        interval = Math.max(1, parseInt(cols[6]) || 1);
        const rawCat = (cols[7] || '').trim();
        category = rawCat && rawCat !== '未分類' ? rawCat : undefined;
      } else if (cols.length === 5) {
        pos = detectPOS(cols[1]);
        def = cols[2];
        ex = cols[3];
        level = parseInt(cols[4]) || 0;
      } else if (cols.length === 4) {
        pos = detectPOS(cols[1]);
        def = cols[2];
        ex = cols[3];
      } else if (cols.length === 3) {
        const p = detectPOS(cols[1]);
        if (p !== 'other' || cols[1].length <= 5) {
          pos = p;
          def = cols[2];
        } else {
          def = cols[1];
          ex = cols[2];
        }
      } else {
        def = cols[1];
      }

      if (term && def) {
        const now = Date.now();
        const id = 'w-' + now + '-' + Math.random().toString(36).substring(2, 7) + '-' + index;
        result.push({
          id,
          term,
          pos,
          def,
          defEn: defEn || undefined,
          ex,
          category,
          level: Math.min(3, Math.max(0, level)),
          interval,
          easeFactor: 2.5,
          timestamp: now,
          lastReview: now,
          nextReview: now + interval * 86400000
        });
      } else {
        invalid++;
      }
    });

    return { added: result, skipped, invalid };
  }
}

export const storage = new StorageService();
