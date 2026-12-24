import { Word, DailyStats, AppSettings, POS, Article, ReaderSettings, SentenceAnalysisData, WordAnalysisData, CloudSyncResult } from '../types';
import { APP_VERSION } from '../data/changelog';
import { DEFAULT_ARTICLES } from '../utils/defaultArticles';
import { normalizePos } from '../utils/pos';
import { parseFiniteNumber, MAX_FIRESTORE_TIMESTAMP_MS, isValidFirestoreDocId } from '../utils/wordBatch';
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
  customCategories: []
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
  const env = (import.meta as any)?.env || {};
  const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyBQ7hfoJkvMNRT4qPoSz5CyJ2KisOAYXSA",
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "vocabmin-app.firebaseapp.com",
    projectId: env.VITE_FIREBASE_PROJECT_ID || "vocabmin-app",
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "vocabmin-app.firebasestorage.app",
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "995953552362",
    appId: env.VITE_FIREBASE_APP_ID || "1:995953552362:web:2b36cd803765a622bca093",
    measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "G-TLX1STZPB3"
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

  public getWordMetaKey(uid?: string): string {
    const id = uid || this.currentUser?.uid || 'guest';
    return `vocabmin_word_meta_${id}`;
  }

  public getWordMetaMap(uid?: string): Record<string, { phonetic?: string; isStarred?: boolean }> {
    try {
      const raw = localStorage.getItem(this.getWordMetaKey(uid));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private clearWordAnalysesPhonetic(terms: string[] | null, uid?: string): void {
    try {
      const key = this.getWordAnalysesKey(uid);
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      let changed = false;
      if (terms === null) {
        for (const k of Object.keys(parsed)) {
          if (parsed[k] && typeof parsed[k] === 'object' && 'phonetic' in parsed[k]) {
            delete parsed[k].phonetic;
            changed = true;
          }
        }
      } else {
        for (const term of terms) {
          const clean = (term || '').trim().toLowerCase();
          if (clean && parsed[clean] && typeof parsed[clean] === 'object' && 'phonetic' in parsed[clean]) {
            delete parsed[clean].phonetic;
            changed = true;
          }
        }
      }
      if (changed) {
        localStorage.setItem(key, JSON.stringify(parsed));
      }
    } catch (e) {
      console.error('Failed to clear word analysis phonetic locally:', e);
    }
  }

  public updateWordMeta(
    term: string,
    patch: { phonetic?: string; isStarred?: boolean },
    uid?: string
  ): void {
    const clean = (term || '').trim().toLowerCase();
    if (!clean) return;
    try {
      const map = this.getWordMetaMap(uid);
      const existing = map[clean] || {};
      const next = { ...existing, ...patch };
      if ('phonetic' in patch && !(patch.phonetic || '').trim()) {
        delete next.phonetic;
        this.clearWordAnalysesPhonetic([clean], uid);
      } else if (!next.phonetic) {
        delete next.phonetic;
      }
      if (!next.isStarred) delete next.isStarred;
      if (Object.keys(next).length === 0) {
        delete map[clean];
      } else {
        map[clean] = next;
      }
      localStorage.setItem(this.getWordMetaKey(uid), JSON.stringify(map));
    } catch (e) {
      console.error('Failed to update word meta locally:', e);
    }
  }

  public syncWordMetaFromWords(words: Word[], uid?: string): void {
    try {
      const map = this.getWordMetaMap(uid);
      let changed = false;
      const clearedPhoneticTerms: string[] = [];
      for (const w of words) {
        const clean = (w.term || '').trim().toLowerCase();
        if (!clean) continue;
        if (w.phonetic && w.phonetic.trim()) {
          if (!map[clean]) map[clean] = {};
          if (map[clean].phonetic !== w.phonetic.trim()) {
            map[clean].phonetic = w.phonetic.trim();
            changed = true;
          }
        } else if (w.phonetic === '') {
          if (map[clean]?.phonetic) {
            delete map[clean].phonetic;
            changed = true;
          }
          clearedPhoneticTerms.push(clean);
        }
        if (typeof w.isStarred === 'boolean') {
          if (!map[clean]) map[clean] = {};
          if (w.isStarred) {
            if (!map[clean].isStarred) {
              map[clean].isStarred = true;
              changed = true;
            }
          } else if (map[clean].isStarred) {
            delete map[clean].isStarred;
            changed = true;
          }
        }
        if (map[clean] && Object.keys(map[clean]).length === 0) {
          delete map[clean];
        }
      }
      if (clearedPhoneticTerms.length > 0) {
        this.clearWordAnalysesPhonetic(clearedPhoneticTerms, uid);
      }
      if (changed) {
        localStorage.setItem(this.getWordMetaKey(uid), JSON.stringify(map));
      }
    } catch (e) {
      console.error('Failed to sync word meta from words:', e);
    }
  }

  public hydrateWordsWithMeta(words: Word[], uid?: string): Word[] {
    const map = this.getWordMetaMap(uid);
    const analyses = this.getLocalWordAnalyses(uid);
    return words.map((w) => {
      const clean = (w.term || '').trim().toLowerCase();
      const meta = map[clean];
      const analysisPhonetic = analyses?.[clean]?.phonetic;
      const phonetic = w.phonetic || meta?.phonetic || analysisPhonetic || undefined;
      const isStarred = typeof w.isStarred === 'boolean' ? w.isStarred : Boolean(meta?.isStarred);
      if (phonetic || isStarred) {
        return {
          ...w,
          ...(phonetic ? { phonetic } : {}),
          ...(isStarred ? { isStarred: true } : {})
        };
      }
      return w;
    });
  }

  public deleteWordMeta(terms: string[], uid?: string): void {
    if (!Array.isArray(terms) || terms.length === 0) return;
    try {
      const map = this.getWordMetaMap(uid);
      let changed = false;
      for (const term of terms) {
        const clean = (term || '').trim().toLowerCase();
        if (clean && map[clean]) {
          delete map[clean];
          changed = true;
        }
      }
      if (changed) {
        localStorage.setItem(this.getWordMetaKey(uid), JSON.stringify(map));
      }
      this.clearWordAnalysesPhonetic(terms, uid);
    } catch (e) {
      console.error('Failed to delete word meta locally:', e);
    }
  }

  public clearWordMeta(uid?: string): void {
    try {
      localStorage.removeItem(this.getWordMetaKey(uid));
      this.clearWordAnalysesPhonetic(null, uid);
    } catch (e) {
      console.error('Failed to clear word meta locally:', e);
    }
  }

  public renameWordMeta(oldTerm: string, newTerm: string, uid?: string): void {
    const oldKey = (oldTerm || '').trim().toLowerCase();
    const newKey = (newTerm || '').trim().toLowerCase();
    if (!oldKey || !newKey || oldKey === newKey) return;
    try {
      const map = this.getWordMetaMap(uid);
      if (!map[oldKey]) return;
      map[newKey] = { ...map[oldKey], ...(map[newKey] || {}) };
      delete map[oldKey];
      localStorage.setItem(this.getWordMetaKey(uid), JSON.stringify(map));
    } catch (e) {
      console.error('Failed to rename word meta locally:', e);
    }
  }

  // Local-only offline dirty tracking (never written to Firestore so firestore.rules hasOnly is untouched)
  private getSyncMetaKey(uid?: string): string {
    const id = uid || this.currentUser?.uid || 'guest';
    return `vocabmin_sync_meta_${id}`;
  }

  public getSyncMeta(uid?: string): SyncMeta {
    try {
      const raw = localStorage.getItem(this.getSyncMetaKey(uid));
      if (!raw) return { dirtyWords: {}, deletedIds: {} };
      const parsed = JSON.parse(raw);
      return {
        dirtyWords: parsed?.dirtyWords && typeof parsed.dirtyWords === 'object' ? parsed.dirtyWords : {},
        deletedIds: parsed?.deletedIds && typeof parsed.deletedIds === 'object' ? parsed.deletedIds : {},
        pendingClearAt: typeof parsed?.pendingClearAt === 'number' ? parsed.pendingClearAt : undefined,
        settingsDirtyAt: typeof parsed?.settingsDirtyAt === 'number' ? parsed.settingsDirtyAt : undefined,
        statsDirtyAt: typeof parsed?.statsDirtyAt === 'number' ? parsed.statsDirtyAt : undefined,
        lastCloudSyncedAt: typeof parsed?.lastCloudSyncedAt === 'number' ? parsed.lastCloudSyncedAt : undefined
      };
    } catch {
      return { dirtyWords: {}, deletedIds: {} };
    }
  }

  private saveSyncMeta(meta: SyncMeta, uid?: string): void {
    try {
      localStorage.setItem(this.getSyncMetaKey(uid), JSON.stringify(meta));
    } catch (e) {
      console.error('Failed to save sync meta:', e);
    }
  }

  private lastMetaTs = 0;

  private nextMetaTimestamp(existingMax = 0): number {
    const next = Math.max(Date.now(), this.lastMetaTs + 1, existingMax + 1);
    this.lastMetaTs = next;
    return next;
  }

  public getLastCloudSyncedAt(uid?: string): number | undefined {
    const meta = this.getSyncMeta(uid);
    return typeof meta.lastCloudSyncedAt === 'number' && meta.lastCloudSyncedAt > 0
      ? meta.lastCloudSyncedAt
      : undefined;
  }

  public setLastCloudSyncedAt(ts: number, uid?: string): void {
    if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return;
    const meta = this.getSyncMeta(uid);
    if ((meta.lastCloudSyncedAt || 0) >= ts) return;
    meta.lastCloudSyncedAt = ts;
    this.saveSyncMeta(meta, uid);
  }

  public markWordsDirty(ids: string[], uid?: string): number {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    const meta = this.getSyncMeta(uid);
    if (!meta.deletedIds) meta.deletedIds = {};
    let existingMax = 0;
    for (const id of ids) {
      if (id) {
        existingMax = Math.max(existingMax, meta.dirtyWords[id] || 0, meta.deletedIds[id] || 0);
      }
    }
    const ts = this.nextMetaTimestamp(existingMax);
    for (const id of ids) {
      if (id) {
        meta.dirtyWords[id] = ts;
        delete meta.deletedIds[id];
      }
    }
    this.saveSyncMeta(meta, uid);
    return ts;
  }

  public clearDirtyWords(ids: string[], uid?: string, upTo?: number | Record<string, number>): void {
    if (!Array.isArray(ids) || ids.length === 0) return;
    const meta = this.getSyncMeta(uid);
    let changed = false;
    for (const id of ids) {
      if (!id || !(id in meta.dirtyWords)) continue;
      const threshold = typeof upTo === 'number' ? upTo : upTo?.[id];
      if (upTo === undefined || (threshold !== undefined && meta.dirtyWords[id] <= threshold)) {
        delete meta.dirtyWords[id];
        changed = true;
      }
    }
    if (changed) this.saveSyncMeta(meta, uid);
  }

  public markWordsDeleted(ids: string[], uid?: string): number {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    const meta = this.getSyncMeta(uid);
    if (!meta.deletedIds) meta.deletedIds = {};
    let existingMax = 0;
    for (const id of ids) {
      if (id) {
        existingMax = Math.max(existingMax, meta.deletedIds[id] || 0, meta.dirtyWords[id] || 0);
      }
    }
    const ts = this.nextMetaTimestamp(existingMax);
    for (const id of ids) {
      if (id) {
        meta.deletedIds[id] = ts;
        delete meta.dirtyWords[id];
      }
    }
    this.saveSyncMeta(meta, uid);
    return ts;
  }

  public clearDeletedWords(ids: string[], uid?: string, upTo?: number | Record<string, number>): void {
    if (!Array.isArray(ids) || ids.length === 0) return;
    const meta = this.getSyncMeta(uid);
    if (!meta.deletedIds) return;
    let changed = false;
    for (const id of ids) {
      if (!id || !(id in meta.deletedIds)) continue;
      const threshold = typeof upTo === 'number' ? upTo : upTo?.[id];
      if (upTo === undefined || (threshold !== undefined && meta.deletedIds[id] <= threshold)) {
        delete meta.deletedIds[id];
        changed = true;
      }
    }
    if (changed) this.saveSyncMeta(meta, uid);
  }

  public markPendingClearAll(uid?: string): number {
    const meta = this.getSyncMeta(uid);
    const ts = this.nextMetaTimestamp(meta.pendingClearAt || 0);
    meta.pendingClearAt = ts;
    meta.dirtyWords = {};
    meta.deletedIds = {};
    this.saveSyncMeta(meta, uid);
    return ts;
  }

  public clearPendingClearAll(uid?: string, upTo?: number): void {
    const meta = this.getSyncMeta(uid);
    if (meta.pendingClearAt !== undefined && (upTo === undefined || meta.pendingClearAt <= upTo)) {
      delete meta.pendingClearAt;
      this.saveSyncMeta(meta, uid);
    }
  }

  public markSettingsDirty(uid?: string): number {
    const meta = this.getSyncMeta(uid);
    const ts = this.nextMetaTimestamp(meta.settingsDirtyAt || 0);
    meta.settingsDirtyAt = ts;
    this.saveSyncMeta(meta, uid);
    return ts;
  }

  public clearSettingsDirty(uid?: string, upTo?: number): void {
    const meta = this.getSyncMeta(uid);
    if (meta.settingsDirtyAt !== undefined && (upTo === undefined || meta.settingsDirtyAt <= upTo)) {
      delete meta.settingsDirtyAt;
      this.saveSyncMeta(meta, uid);
    }
  }

  public markStatsDirty(uid?: string): number {
    const meta = this.getSyncMeta(uid);
    const ts = this.nextMetaTimestamp(meta.statsDirtyAt || 0);
    meta.statsDirtyAt = ts;
    this.saveSyncMeta(meta, uid);
    return ts;
  }

  public clearStatsDirty(uid?: string, upTo?: number): void {
    const meta = this.getSyncMeta(uid);
    if (meta.statsDirtyAt !== undefined && (upTo === undefined || meta.statsDirtyAt <= upTo)) {
      delete meta.statsDirtyAt;
      this.saveSyncMeta(meta, uid);
    }
  }

  public clearAllSyncMeta(uid?: string): void {
    try {
      localStorage.removeItem(this.getSyncMetaKey(uid));
    } catch {
      // ignore
    }
  }

  public toCloudSafeWord<T extends Partial<Word>>(
    w: T,
    options?: { clearEmptyOptional?: boolean }
  ): Record<string, any> {
    const allowed: (keyof Word)[] = [
      'id',
      'term',
      'pos',
      'def',
      'defEn',
      'ex',
      'category',
      'level',
      'interval',
      'easeFactor',
      'timestamp',
      'lastReview',
      'nextReview'
    ];
    const clearEmpty = Boolean(options?.clearEmptyOptional);
    const out: Record<string, any> = {};
    for (const key of allowed) {
      const hasKey = key in w;
      const val = w[key];
      if (key === 'category' || key === 'defEn' || key === 'ex') {
        const strVal = typeof val === 'string' ? val.trim() : '';
        if (val === undefined || val === null || strVal === '') {
          if (clearEmpty || hasKey) {
            out[key] = deleteField();
          }
        } else {
          out[key] = strVal;
        }
        continue;
      }
      if (val !== undefined && val !== null) {
        if (typeof val === 'number') {
          if (Number.isFinite(val) && val >= 0) out[key] = val;
        } else if (typeof val === 'string') {
          const trimmed = val.trim();
          if ((key === 'id' || key === 'term') && !trimmed) {
            continue;
          }
          out[key] = trimmed;
        }
      }
    }
    return out;
  }

  // Local Storage Methods (Isolated by UID)
  public getLocalWords(uid?: string): Word[] {
    try {
      const key = this.getWordsKey(uid);
      const data = localStorage.getItem(key);
      if (data !== null) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return this.hydrateWordsWithMeta(parsed, uid);
      }
      return [];
    } catch {
      return [];
    }
  }

  public saveLocalWords(words: Word[], uid?: string): void {
    try {
      this.syncWordMetaFromWords(words, uid);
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
    hasSynced?: boolean;
    lastClearedAt?: number;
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
      }
      // M-A5: When settings doc is missing, leave cloudSettings = undefined so
      // reconcileLocalAndCloudData drives the awaited push and only clears dirty on success.

      // 2. Stats
      let cloudStats: DailyStats | undefined;
      const statsSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'stats'));
      if (statsSnap.exists()) {
        cloudStats = statsSnap.data() as DailyStats;
      }
      // Leave cloudStats = undefined when missing so reconcile drives awaited push.

      // 3. Words - strictly isolated by UID; virgin accounts are seeded by reconcileLocalAndCloudData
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
        const hydrated = this.hydrateWordsWithMeta(cloudWords, uid);
        cloudWords.length = 0;
        cloudWords.push(...hydrated);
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

      const remoteLastSyncedAt = typeof metaData?.lastSyncedAt === 'number' ? metaData.lastSyncedAt : undefined;
      if (remoteLastSyncedAt && remoteLastSyncedAt > 0) {
        this.setLastCloudSyncedAt(remoteLastSyncedAt, uid);
      }

      return {
        words: cloudWords,
        stats: cloudStats,
        settings: cloudSettings,
        articles: cloudArticles,
        homeConfig: cloudHomeConfig,
        readerSettings: cloudReaderSettings,
        lastSyncedAt: remoteLastSyncedAt,
        hasSynced: Boolean(metaData?.hasSynced),
        lastClearedAt: typeof metaData?.lastClearedAt === 'number' ? metaData.lastClearedAt : undefined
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
    fallbackUid?: string,
    options?: { expectedLastSyncedAt?: number; forceOverwrite?: boolean }
  ): Promise<CloudSyncResult> {
    const run = async (): Promise<CloudSyncResult> => {
      const uid = this.getResolvedUid(fallbackUid);
      if (!uid) {
        return { success: false, wordCount: 0, error: '尚未登入帳號或找不到使用者識別碼 (UID)' };
      }
      if (!firestoreDb) {
        return { success: false, wordCount: 0, error: 'Firebase 雲端資料庫尚未初始化，請檢查網路連線' };
      }

      try {
        // M-A1: Guard manual full push against overwriting newer remote changes
        if (!options?.forceOverwrite && options?.expectedLastSyncedAt !== undefined) {
          const metaSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'));
          const remoteLastSyncedAt = metaSnap.data()?.lastSyncedAt;
          if (typeof remoteLastSyncedAt === 'number' && remoteLastSyncedAt > options.expectedLastSyncedAt) {
            return {
              success: false,
              wordCount: 0,
              conflict: true,
              code: 'sync-conflict',
              error: '雲端已有較新變更，已中止覆寫以免遺失其他裝置資料。請先「從雲端拉取並合併」後再推送。'
            };
          }
        }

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

        // 2. Sanitize and ensure valid Firestore doc IDs for all words (M-A7)
        const now = Date.now();
        const usedIds = new Set<string>();
        const sanitizedWords: Word[] = words.map((w, idx) => {
          const rawId = typeof w.id === 'string' ? w.id.trim() : '';
          let safeId = isValidFirestoreDocId(rawId) && !usedIds.has(rawId) ? rawId : '';
          if (!safeId) {
            do {
              safeId = `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
            } while (usedIds.has(safeId));
          }
          usedIds.add(safeId);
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
            const cleanWord = this.toCloudSafeWord(w, { clearEmptyOptional: true });
            batch.set(doc(firestoreDb, 'users', uid, 'words', w.id), cleanWord, { merge: true });
          });
          await batch.commit();
        }

        // 4. Articles reconciliation (if provided)
        if (articles !== undefined) {
          await this.saveCloudArticles(articles, uid);
        }

        // 5. Update metadata document
        const syncedAt = Date.now();
        await setDoc(
          doc(firestoreDb, 'users', uid, 'data', 'meta'),
          {
            hasSynced: true,
            wordCount: sanitizedWords.length,
            lastSyncedAt: syncedAt
          },
          { merge: true }
        );
        this.setLastCloudSyncedAt(syncedAt, uid);

        return {
          success: true,
          wordCount: sanitizedWords.length,
          lastSyncedAt: syncedAt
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
    };
    const next = this.cloudSyncQueue.then(run, run);
    this.cloudSyncQueue = next.catch(() => {});
    return next;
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

  // Direct Cloud Database Mutations (Immediate Firestore Execution) — return boolean (#2, #3, M-A2)
  public async clearCloudWords(
    fallbackUid?: string,
    options?: { clearBeforeTimestamp?: number }
  ): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;

    try {
      const cutoff = options?.clearBeforeTimestamp ?? Date.now();
      const [snap, metaSnap] = await Promise.all([
        getDocs(collection(firestoreDb, 'users', uid, 'words')),
        getDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'))
      ]);
      // M-A2: Only delete words created at or before the clear cutoff so newer words on other devices survive.
      const docsToDelete = snap.docs.filter((d) => {
        const ts = Number((d.data() as any)?.timestamp) || 0;
        return ts <= cutoff;
      });
      for (let i = 0; i < docsToDelete.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = docsToDelete.slice(i, i + 400);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      const remoteLastClearedAt =
        typeof metaSnap.data()?.lastClearedAt === 'number' ? metaSnap.data()!.lastClearedAt : 0;
      const syncedAt = Date.now();
      const remainingCount = Math.max(0, snap.size - docsToDelete.length);
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'), {
        hasSynced: true,
        wordCount: remainingCount,
        lastClearedAt: Math.max(remoteLastClearedAt, cutoff),
        lastSyncedAt: syncedAt
      }, { merge: true });
      this.setLastCloudSyncedAt(syncedAt, uid);
      return true;
    } catch (e) {
      console.error('Failed to clear cloud words:', e);
      return false;
    }
  }

  public async deleteCloudWordsByIds(wordIds: string[], fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    const uniqueIds = Array.from(new Set((wordIds || []).filter((id) => isValidFirestoreDocId(id))));
    if (uniqueIds.length === 0) return true;

    try {
      for (let i = 0; i < uniqueIds.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        const chunk = uniqueIds.slice(i, i + 400);
        chunk.forEach((id) => batch.delete(doc(firestoreDb, 'users', uid, 'words', id)));
        await batch.commit();
      }
      const syncedAt = Date.now();
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: syncedAt },
        { merge: true }
      );
      this.setLastCloudSyncedAt(syncedAt, uid);
      return true;
    } catch (e) {
      console.error('Failed to delete cloud words by ids:', e);
      return false;
    }
  }

  public async deleteCloudWordsByTerm(term: string, fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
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
          hasSynced: true,
          wordCount: Math.max(0, snap.size - toDelete.length),
          lastSyncedAt: Date.now()
        },
        { merge: true }
      );
      return true;
    } catch (e) {
      console.error('Failed to delete cloud words by term:', e);
      return false;
    }
  }

  public async batchDeleteCloudWordsByTerms(terms: string[], fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    if (!terms.length) return true;
    const termSet = new Set(terms.map((t) => t.trim().toLowerCase()).filter(Boolean));
    if (termSet.size === 0) return true;

    try {
      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      const toDelete: any[] = [];
      snap.forEach((d) => {
        const data = d.data() as Word;
        if (data.term && termSet.has(data.term.trim().toLowerCase())) {
          toDelete.push(d.ref);
        }
      });
      for (let i = 0; i < toDelete.length; i += 450) {
        const batch = writeBatch(firestoreDb);
        const chunk = toDelete.slice(i, i + 450);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        {
          hasSynced: true,
          wordCount: Math.max(0, snap.size - toDelete.length),
          lastSyncedAt: Date.now()
        },
        { merge: true }
      );
      return true;
    } catch (e) {
      console.error('Failed to batch delete cloud words by terms:', e);
      return false;
    }
  }

  public async deleteCloudWordById(wordId: string, fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb || !isValidFirestoreDocId(wordId)) return false;
    try {
      await deleteDoc(doc(firestoreDb, 'users', uid, 'words', wordId));
      const syncedAt = Date.now();
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: syncedAt },
        { merge: true }
      );
      this.setLastCloudSyncedAt(syncedAt, uid);
      return true;
    } catch (e) {
      console.error('Failed to delete cloud word by id:', e);
      return false;
    }
  }

  private cloudSyncQueue: Promise<any> = Promise.resolve();

  public async upsertCloudWords(wordsToUpsert: Word[], fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    if (!wordsToUpsert.length) return true;
    try {
      const now = Date.now();
      const sanitized = wordsToUpsert
        .map((w, idx) => {
          const rawId = typeof w.id === 'string' ? w.id.trim() : '';
          const safeId = isValidFirestoreDocId(rawId)
            ? rawId
            : `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
          return { ...w, id: safeId };
        })
        .filter((w) => w.term?.trim());
      if (sanitized.length === 0) return true;
      for (let i = 0; i < sanitized.length; i += 400) {
        const b = writeBatch(firestoreDb);
        const chunk = sanitized.slice(i, i + 400);
        chunk.forEach((w) => {
          const clean = this.toCloudSafeWord(w, { clearEmptyOptional: true });
          b.set(doc(firestoreDb, 'users', uid, 'words', w.id), clean, { merge: true });
        });
        await b.commit();
      }
      const syncedAt = Date.now();
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: syncedAt },
        { merge: true }
      );
      this.setLastCloudSyncedAt(syncedAt, uid);
      return true;
    } catch (e) {
      console.error('Failed to upsert cloud words:', e);
      return false;
    }
  }

  public async reconcileCloudWordGroup(oldIds: string[], newEntries: Word[], fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    try {
      const now = Date.now();
      const sanitized = newEntries.map((w, idx) => {
        const rawId = typeof w.id === 'string' ? w.id.trim() : '';
        const safeId = isValidFirestoreDocId(rawId)
          ? rawId
          : `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
        return { ...w, id: safeId };
      });
      const newIdSet = new Set(sanitized.map((w) => w.id));
      const idsToDelete = (oldIds || []).filter((id) => isValidFirestoreDocId(id) && !newIdSet.has(id));

      const b = writeBatch(firestoreDb);
      idsToDelete.forEach((id) => {
        b.delete(doc(firestoreDb, 'users', uid, 'words', id));
      });
      sanitized.forEach((w) => {
        const clean = this.toCloudSafeWord(w, { clearEmptyOptional: true });
        b.set(doc(firestoreDb, 'users', uid, 'words', w.id), clean, { merge: true });
      });
      await b.commit();

      const syncedAt = Date.now();
      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: syncedAt },
        { merge: true }
      );
      this.setLastCloudSyncedAt(syncedAt, uid);
      return true;
    } catch (e) {
      console.error('Failed to reconcile cloud word group:', e);
      return false;
    }
  }

  public async saveCloudWordsOnly(
    words: Word[],
    fallbackUid?: string,
    options?: { expectedLastSyncedAt?: number }
  ): Promise<CloudSyncResult> {
    const run = async (): Promise<CloudSyncResult> => {
      const uid = this.getResolvedUid(fallbackUid);
      if (!uid) {
        return { success: false, wordCount: 0, error: '尚未登入或找不到使用者識別碼 (UID)' };
      }
      if (!firestoreDb) {
        return { success: false, wordCount: 0, error: 'Firebase 雲端資料庫尚未初始化' };
      }

      try {
        if (options?.expectedLastSyncedAt !== undefined) {
          const metaSnap = await getDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'));
          const remoteLastSyncedAt = metaSnap.data()?.lastSyncedAt;
          if (typeof remoteLastSyncedAt === 'number' && remoteLastSyncedAt > options.expectedLastSyncedAt) {
            return {
              success: false,
              wordCount: 0,
              error: '雲端已有更新資料，已中止全庫覆寫以免遺失其他裝置變更'
            };
          }
        }
        const existingWordsSnap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));

        const now = Date.now();
        const usedIds = new Set<string>();
        const sanitizedWords: Word[] = words.map((w, idx) => {
          const rawId = typeof w.id === 'string' ? w.id.trim() : '';
          let safeId = isValidFirestoreDocId(rawId) && !usedIds.has(rawId) ? rawId : '';
          if (!safeId) {
            do {
              safeId = `w-${w.timestamp || now}-${Math.random().toString(36).substring(2, 7)}-${idx}`;
            } while (usedIds.has(safeId));
          }
          usedIds.add(safeId);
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
            const cleanWord = this.toCloudSafeWord(w, { clearEmptyOptional: true });
            batch.set(doc(firestoreDb, 'users', uid, 'words', w.id), cleanWord, { merge: true });
          });
          await batch.commit();
        }

        const syncedAt = Date.now();
        await setDoc(doc(firestoreDb, 'users', uid, 'data', 'meta'), {
          hasSynced: true,
          wordCount: sanitizedWords.length,
          lastSyncedAt: syncedAt
        }, { merge: true });
        this.setLastCloudSyncedAt(syncedAt, uid);

        return {
          success: true,
          wordCount: sanitizedWords.length,
          lastSyncedAt: syncedAt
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
  // Direct Cloud Database Mutations for Categories (Full-Word Upsert #3)
  // ==========================================
  public async deleteCloudCategory(categoryName: string, affectedWords: Word[], fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    const cleanCat = categoryName.trim().toLowerCase();

    try {
      const upsertMap = new Map<string, Record<string, any>>();
      for (const w of affectedWords || []) {
        if (!isValidFirestoreDocId(w?.id) || !w?.term?.trim()) continue;
        upsertMap.set(w.id, this.toCloudSafeWord({ ...w, category: undefined }, { clearEmptyOptional: true }));
      }

      // Also catch any remote word docs still carrying this category
      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      snap.forEach((d) => {
        if (upsertMap.has(d.id)) return;
        const data = d.data() as Word;
        if (data?.term?.trim() && data?.category && String(data.category).trim().toLowerCase() === cleanCat) {
          upsertMap.set(
            d.id,
            this.toCloudSafeWord({ ...data, id: data.id || d.id, category: undefined }, { clearEmptyOptional: true })
          );
        }
      });

      const entries = Array.from(upsertMap.entries());
      for (let i = 0; i < entries.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        entries.slice(i, i + 400).forEach(([id, payload]) => {
          batch.set(doc(firestoreDb, 'users', uid, 'words', id), payload, { merge: true });
        });
        await batch.commit();
      }

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: Date.now() },
        { merge: true }
      );
      return true;
    } catch (e) {
      console.error('Failed to delete cloud category directly:', e);
      return false;
    }
  }

  public async renameCloudCategory(oldName: string, newName: string, affectedWords: Word[], fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    const cleanOld = oldName.trim().toLowerCase();
    const cleanNew = newName.trim();

    try {
      const upsertMap = new Map<string, Record<string, any>>();
      for (const w of affectedWords || []) {
        if (!w?.id || !w?.term?.trim()) continue;
        upsertMap.set(w.id, this.toCloudSafeWord({ ...w, category: cleanNew }, { clearEmptyOptional: true }));
      }

      const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
      snap.forEach((d) => {
        if (upsertMap.has(d.id)) return;
        const data = d.data() as Word;
        if (data?.term?.trim() && data?.category && String(data.category).trim().toLowerCase() === cleanOld) {
          upsertMap.set(
            d.id,
            this.toCloudSafeWord({ ...data, id: data.id || d.id, category: cleanNew }, { clearEmptyOptional: true })
          );
        }
      });

      const entries = Array.from(upsertMap.entries());
      for (let i = 0; i < entries.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        entries.slice(i, i + 400).forEach(([id, payload]) => {
          batch.set(doc(firestoreDb, 'users', uid, 'words', id), payload, { merge: true });
        });
        await batch.commit();
      }

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: Date.now() },
        { merge: true }
      );
      return true;
    } catch (e) {
      console.error('Failed to rename cloud category directly:', e);
      return false;
    }
  }

  public async batchUpdateCloudWordsCategory(
    affectedWords: Word[],
    newCategory?: string,
    terms?: string[],
    fallbackUid?: string
  ): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    const cleanCat = newCategory?.trim();
    const isUncategorized = !cleanCat || cleanCat === '未分類';

    try {
      const upsertMap = new Map<string, Record<string, any>>();
      for (const w of affectedWords || []) {
        if (!isValidFirestoreDocId(w?.id) || !w?.term?.trim()) continue;
        upsertMap.set(
          w.id,
          this.toCloudSafeWord(
            { ...w, category: isUncategorized ? undefined : cleanCat },
            { clearEmptyOptional: true }
          )
        );
      }

      if (terms && terms.length > 0) {
        const termsLower = new Set(terms.map((t) => t.trim().toLowerCase()));
        const snap = await getDocs(collection(firestoreDb, 'users', uid, 'words'));
        snap.forEach((d) => {
          if (upsertMap.has(d.id)) return;
          const data = d.data() as Word;
          if (data?.term?.trim() && termsLower.has(data.term.trim().toLowerCase())) {
            upsertMap.set(
              d.id,
              this.toCloudSafeWord(
                { ...data, id: data.id || d.id, category: isUncategorized ? undefined : cleanCat },
                { clearEmptyOptional: true }
              )
            );
          }
        });
      }

      const entries = Array.from(upsertMap.entries());
      if (entries.length === 0) return true;

      for (let i = 0; i < entries.length; i += 400) {
        const batch = writeBatch(firestoreDb);
        entries.slice(i, i + 400).forEach(([id, payload]) => {
          batch.set(doc(firestoreDb, 'users', uid, 'words', id), payload, { merge: true });
        });
        await batch.commit();
      }

      await setDoc(
        doc(firestoreDb, 'users', uid, 'data', 'meta'),
        { hasSynced: true, lastSyncedAt: Date.now() },
        { merge: true }
      );
      return true;
    } catch (e) {
      console.error('Failed to batch update cloud words category directly:', e);
      return false;
    }
  }

  public async saveCloudSettings(settings: AppSettings, fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    try {
      const { geminiApiKey: _omitKey, merriamWebsterApiKey: _omitMwKey, ...cloudSafeSettings } = settings;
      const clean = JSON.parse(JSON.stringify(cloudSafeSettings));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'settings'), { ...clean, geminiApiKey: deleteField() }, { merge: true });
      return true;
    } catch (e) {
      console.error('Failed to save cloud settings:', e);
      return false;
    }
  }

  public async saveCloudStats(stats: DailyStats, fallbackUid?: string): Promise<boolean> {
    const uid = this.getResolvedUid(fallbackUid);
    if (!uid || !firestoreDb) return false;
    try {
      const clean = JSON.parse(JSON.stringify(stats));
      await setDoc(doc(firestoreDb, 'users', uid, 'data', 'stats'), clean);
      return true;
    } catch (e) {
      console.error('Failed to save cloud stats:', e);
      return false;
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
      schemaVersion: '7.2-react',
      appVersion: APP_VERSION,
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
  public parseBulkText(text: string): { added: Word[]; skipped: number; invalid: number; invalidLines: string[]; format: 'json' | 'csv' } {
    const detectPOS = (str: string): POS => normalizePos(str);

    const trimmedAll = text.replace(/^\uFEFF/, '').trim();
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
            const termRaw = item?.term ?? item?.word;
            const defRaw = item?.def ?? item?.meaning;
            const term = typeof termRaw === 'string' ? termRaw.trim() : '';
            const def = typeof defRaw === 'string' ? defRaw.trim() : '';
            if (!term || !def) {
              invalidJson++;
              return;
            }
            const parsedLevel = parseFiniteNumber(item?.level);
            const levelNum = parsedLevel !== undefined ? Math.min(3, Math.max(0, Math.round(parsedLevel))) : 0;
            const parsedInterval = parseFiniteNumber(item?.interval);
            const intervalNum = parsedInterval !== undefined && parsedInterval >= 1 ? Math.min(100000, Math.round(parsedInterval)) : 1;
            const parsedEase = parseFiniteNumber(item?.easeFactor);
            const easeFactorNum = parsedEase !== undefined && parsedEase > 0
              ? parseFloat(Math.min(5.0, Math.max(1.3, parsedEase)).toFixed(2))
              : 2.5;
            const rawCat = typeof item?.category === 'string' ? item.category.trim() : '';
            const rawPhonetic = typeof item?.phonetic === 'string' ? item.phonetic.trim() : '';
            const parsedLastReview = parseFiniteNumber(item?.lastReview);
            const parsedTimestamp = parseFiniteNumber(item?.timestamp);
            const parsedNextReview = parseFiniteNumber(item?.nextReview);
            addedFromJson.push({
              id: 'w-' + now + '-' + Math.random().toString(36).substring(2, 7) + '-' + index,
              term,
              pos: detectPOS(typeof item?.pos === 'string' ? item.pos : undefined as any),
              def,
              defEn: typeof item?.defEn === 'string' ? item.defEn.trim() || undefined : undefined,
              ex: typeof item?.ex === 'string' ? item.ex.trim() : (typeof item?.example === 'string' ? item.example.trim() : ''),
              category: rawCat && rawCat !== '未分類' ? rawCat : undefined,
              ...(rawPhonetic ? { phonetic: rawPhonetic } : {}),
              ...(item?.isStarred === true ? { isStarred: true } : {}),
              level: levelNum,
              interval: intervalNum,
              easeFactor: easeFactorNum,
              timestamp: parsedTimestamp !== undefined && parsedTimestamp > 0 && parsedTimestamp <= MAX_FIRESTORE_TIMESTAMP_MS ? parsedTimestamp : now,
              lastReview: parsedLastReview !== undefined && parsedLastReview >= 0 && parsedLastReview <= MAX_FIRESTORE_TIMESTAMP_MS ? parsedLastReview : now,
              nextReview: parsedNextReview !== undefined && parsedNextReview > 0 && parsedNextReview <= MAX_FIRESTORE_TIMESTAMP_MS ? parsedNextReview : now + intervalNum * 86400000
            });
          });
          return { added: addedFromJson, skipped: 0, invalid: invalidJson, invalidLines: [], format: 'json' };
        }
      } catch {
        // Fall through to CSV/TSV parser if JSON parsing fails
      }
    }

    // Quote-aware CSV record splitter preserving multiline quoted fields (A-S2)
    const splitCsvRecords = (input: string): string[] => {
      const records: string[] = [];
      let current = '';
      let inQuote = false;
      for (let i = 0; i < input.length; i++) {
        const c = input[i];
        if (c === '"') {
          if (inQuote && input[i + 1] === '"') {
            current += '""';
            i++;
          } else {
            inQuote = !inQuote;
            current += c;
          }
        } else if ((c === '\n' || c === '\r') && !inQuote) {
          if (c === '\r' && input[i + 1] === '\n') i++;
          records.push(current);
          current = '';
        } else {
          current += c;
        }
      }
      if (current.length > 0) records.push(current);
      return records;
    };

    const lines = splitCsvRecords(text.replace(/^\uFEFF/, ''));
    const result: Word[] = [];
    const invalidLines: string[] = [];
    let skipped = 0;
    let invalid = 0;
    let hasCsvHeader = false;
    let firstNonEmptySeen = false;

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

    const explicitPosRegex = /^(n\.?|v\.?|vt\.?|vi\.?|adj\.?|adv\.?|phr\.?|pron\.?|prep\.?|conj\.?|other|noun|verb|adjective|adverb|phrase|名詞|動詞|形容詞|副詞|片語|其他)$/i;

    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const cols = parseLine(trimmed);
      if (!firstNonEmptySeen) {
        firstNonEmptySeen = true;
        if (
          trimmed.toLowerCase().includes('word,pos') ||
          trimmed.toLowerCase().includes('word\tpos') ||
          (cols[0]?.toLowerCase() === 'word' && cols[1]?.toLowerCase() === 'pos')
        ) {
          hasCsvHeader = true;
          return; // skip header
        }
      }

      if (cols.length < 2) {
        invalid++;
        invalidLines.push(trimmed);
        return;
      }

      // Guard against misclassifying plain comma-separated bare English word lists
      // (e.g. "epiphany, resilient, flibberdaxle") while allowing valid 2-col CSV ("apple, fruit")
      // and 3-col English CSV ("apple, red fruit, eat it" or "apple, n, fruit").
      if (!hasCsvHeader && !trimmed.includes('\t') && !trimmed.includes('"') && cols.length >= 3) {
        const isExplicitPos = explicitPosRegex.test((cols[1] || '').trim());
        const allBareSingleWords = cols.every((c) => /^[a-zA-Z][a-zA-Z'-]{1,28}$/.test(c.trim()));
        if (!isExplicitPos && allBareSingleWords) {
          invalid++;
          invalidLines.push(trimmed);
          return;
        }
      }

      const term = cols[0];
      let pos: POS = 'other';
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
        if (explicitPosRegex.test((cols[1] || '').trim())) {
          pos = detectPOS(cols[1]);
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
        invalidLines.push(trimmed);
      }
    });

    return { added: result, skipped, invalid, invalidLines, format: 'csv' };
  }
}

export interface SyncMeta {
  dirtyWords: Record<string, number>;
  deletedIds?: Record<string, number>;
  pendingClearAt?: number;
  settingsDirtyAt?: number;
  statsDirtyAt?: number;
  lastCloudSyncedAt?: number;
}

const normStr = (v?: string | null): string => (typeof v === 'string' ? v.trim() : '');

export function isSameCloudWord(a: Word, b: Word): boolean {
  return (
    normStr(a.term) === normStr(b.term) &&
    normStr(a.pos) === normStr(b.pos) &&
    normStr(a.def) === normStr(b.def) &&
    normStr(a.defEn) === normStr(b.defEn) &&
    normStr(a.ex) === normStr(b.ex) &&
    normStr(a.category) === normStr(b.category) &&
    (a.level || 0) === (b.level || 0) &&
    (a.interval || 1) === (b.interval || 1) &&
    (a.easeFactor || 2.5) === (b.easeFactor || 2.5) &&
    (a.timestamp || 0) === (b.timestamp || 0) &&
    (a.lastReview || 0) === (b.lastReview || 0) &&
    (a.nextReview || 0) === (b.nextReview || 0)
  );
}

export function isSameCloudSettings(a: AppSettings, b?: Partial<AppSettings> | null): boolean {
  if (!b) return false;
  const { geminiApiKey: _a1, merriamWebsterApiKey: _a2, ...restA } = a;
  const { geminiApiKey: _b1, merriamWebsterApiKey: _b2, ...restB } = b as AppSettings;
  const keys = new Set([...Object.keys(restA), ...Object.keys(restB)]);
  for (const k of keys) {
    const va = (restA as any)[k];
    const vb = (restB as any)[k];
    if (Array.isArray(va) || Array.isArray(vb)) {
      if (JSON.stringify(va || []) !== JSON.stringify(vb || [])) return false;
    } else if (va !== vb) {
      return false;
    }
  }
  return true;
}

/**
 * Pure reconciliation helper for offline edits, tombstones, clear-all, and clock-skew-safe dirty checks (#2, #3, #4).
 * Never adds `updatedAt` to Word objects (firestore.rules hasOnly compliant).
 */
export function reconcileLocalAndCloudData(params: {
  localWords: Word[];
  cloudWords: Word[];
  localStats: DailyStats;
  cloudStats?: DailyStats;
  localSettings: AppSettings;
  cloudSettings?: Partial<AppSettings> | null;
  syncMeta: SyncMeta;
  cloudLastSyncedAt?: number;
  cloudHasSynced?: boolean;
  cloudLastClearedAt?: number;
}): {
  mergedWords: Word[];
  wordsToPush: Word[];
  wordIdsToDeleteFromCloud: string[];
  needsCloudClear: boolean;
  pendingClearCutoff: number;
  resolvedDeletedIds: string[];
  alreadySyncedDirtyWordIds: string[];
  mergedStats: DailyStats;
  statsNeedPush: boolean;
  mergedSettings: AppSettings;
  settingsNeedPush: boolean;
} {
  const {
    localWords,
    cloudWords,
    localStats,
    cloudStats,
    localSettings,
    cloudSettings,
    syncMeta,
    cloudHasSynced = false,
    cloudLastClearedAt = 0
  } = params;

  const dirtyMap = syncMeta?.dirtyWords || {};
  const deletedMap = syncMeta?.deletedIds || {};
  const pendingClearAt = syncMeta?.pendingClearAt || 0;
  const effectiveCloudHasSynced = Boolean(cloudHasSynced) || cloudLastClearedAt > 0;

  const localIds = new Set(localWords.map((w) => w.id));
  const cloudById = new Map<string, Word>();
  for (const cw of cloudWords) {
    if (cw?.id) cloudById.set(cw.id, cw);
  }

  const wordIdsToDeleteFromCloud = new Set<string>();
  const resolvedDeletedIds: string[] = [];
  const alreadySyncedDirtyWordIds: string[] = [];
  let needsCloudClear = false;

  // Resolve tombstones already absent from cloud
  for (const delId of Object.keys(deletedMap)) {
    if (!cloudById.has(delId)) {
      resolvedDeletedIds.push(delId);
    }
  }

  const mergedById = new Map<string, Word>();
  const wordsToPush: Word[] = [];

  if (pendingClearAt > 0) {
    // M-A2: Offline clear-all pending: delete ONLY cloud words created at or before pendingClearAt
    // so words added on another device AFTER pendingClearAt survive.
    needsCloudClear = true;
    for (const cw of cloudWords) {
      if (!cw?.id) continue;
      const cwTs = cw.timestamp || 0;
      const deletedTs = deletedMap[cw.id];
      if (deletedTs !== undefined && deletedTs >= cwTs) {
        wordIdsToDeleteFromCloud.add(cw.id);
        continue;
      }
      if (cwTs > pendingClearAt) {
        mergedById.set(cw.id, cw);
      } else if (!localIds.has(cw.id)) {
        wordIdsToDeleteFromCloud.add(cw.id);
      }
    }
    for (const lw of localWords) {
      if (lw.id in deletedMap) continue;
      if ((dirtyMap[lw.id] || 0) >= pendingClearAt || (lw.timestamp || 0) >= pendingClearAt) {
        mergedById.set(lw.id, lw);
        wordsToPush.push(lw);
      }
    }
  } else {
    for (const cw of cloudWords) {
      if (!cw?.id) continue;
      if (cw.id in deletedMap && !localIds.has(cw.id)) {
        // Tombstone wins: delete from cloud instead of resurrecting locally
        wordIdsToDeleteFromCloud.add(cw.id);
        continue;
      }
      mergedById.set(cw.id, cw);
    }

    for (const lw of localWords) {
      if (lw.id in deletedMap) continue;
      const cw = cloudById.get(lw.id);
      if (!cw) {
        // Local word missing from cloud
        if (effectiveCloudHasSynced) {
          // Cross-device delete/clear: only keep if explicitly dirty after any cloud clear-all (#2)
          if (lw.id in dirtyMap) {
            if (cloudLastClearedAt > 0 && dirtyMap[lw.id] <= cloudLastClearedAt) {
              continue;
            }
            mergedById.set(lw.id, lw);
            wordsToPush.push(lw);
          }
        } else {
          // Virgin cloud account: seed local word to cloud
          mergedById.set(lw.id, lw);
          wordsToPush.push(lw);
        }
        continue;
      }

      // Word exists in both local and cloud: content-based dirty check avoids clock-skew bugs (#4)
      if (lw.id in dirtyMap) {
        if (!isSameCloudWord(lw, cw)) {
          mergedById.set(lw.id, lw);
          wordsToPush.push(lw);
        } else {
          alreadySyncedDirtyWordIds.push(lw.id);
        }
        continue;
      }

      // Fallback: even without a dirty flag, keep newer local SRS review progress
      const localReview = lw.lastReview || 0;
      const cloudReview = cw.lastReview || 0;
      if (localReview > cloudReview) {
        const merged: Word = {
          ...cw,
          level: lw.level,
          interval: lw.interval,
          easeFactor: lw.easeFactor,
          lastReview: lw.lastReview,
          nextReview: lw.nextReview
        };
        mergedById.set(lw.id, merged);
        wordsToPush.push(merged);
      }
    }
  }

  // Merge stats taking Math.max per date for each metric
  const mergedStats: DailyStats = { ...(cloudStats || {}) };
  let statsNeedPush = false;
  const allDates = new Set([...Object.keys(localStats || {}), ...Object.keys(cloudStats || {})]);
  for (const date of allDates) {
    const l = localStats?.[date];
    const c = cloudStats?.[date];
    const added = Math.max(l?.added || 0, c?.added || 0);
    const reviewed = Math.max(l?.reviewed || 0, c?.reviewed || 0);
    const quizzes = Math.max(l?.quizzes || 0, c?.quizzes || 0);
    mergedStats[date] = { added, reviewed, quizzes };
    if (!c || added > (c.added || 0) || reviewed > (c.reviewed || 0) || quizzes > (c.quizzes || 0)) {
      if (added > 0 || reviewed > 0 || quizzes > 0) statsNeedPush = true;
    }
  }
  if (syncMeta?.statsDirtyAt !== undefined && !cloudStats && Object.keys(mergedStats).length > 0) {
    statsNeedPush = true;
  }

  // Settings: content-based dirty check avoids clock-skew loss (#4); M-A5 push when cloud doc missing
  const localApiKeys = {
    geminiApiKey: localSettings.geminiApiKey || '',
    merriamWebsterApiKey: localSettings.merriamWebsterApiKey || ''
  };
  let mergedSettings: AppSettings;
  let settingsNeedPush = false;
  if (!cloudSettings) {
    mergedSettings = { ...DEFAULT_SETTINGS, ...localSettings, ...localApiKeys };
    settingsNeedPush = true;
  } else if (syncMeta?.settingsDirtyAt !== undefined) {
    if (!isSameCloudSettings(localSettings, cloudSettings)) {
      mergedSettings = { ...DEFAULT_SETTINGS, ...cloudSettings, ...localSettings, ...localApiKeys };
      settingsNeedPush = true;
    } else {
      mergedSettings = { ...DEFAULT_SETTINGS, ...localSettings, ...cloudSettings, ...localApiKeys };
    }
  } else {
    mergedSettings = { ...DEFAULT_SETTINGS, ...localSettings, ...cloudSettings, ...localApiKeys };
  }

  return {
    mergedWords: Array.from(mergedById.values()),
    wordsToPush,
    wordIdsToDeleteFromCloud: Array.from(wordIdsToDeleteFromCloud),
    needsCloudClear,
    pendingClearCutoff: pendingClearAt,
    resolvedDeletedIds,
    alreadySyncedDirtyWordIds,
    mergedStats,
    statsNeedPush,
    mergedSettings,
    settingsNeedPush
  };
}

export const storage = new StorageService();
