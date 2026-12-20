import {
  AppSettings,
  Article,
  CloudSyncResult,
  DailyStats,
  ReaderSettings,
  Word
} from '../types';
import type { HomeConfig } from './homeConfig';
import {
  reconcileLocalAndCloudData,
  type SyncMeta
} from '../services/storage';

export interface CloudPullPayload {
  words: Word[];
  stats?: DailyStats;
  settings?: AppSettings;
  articles?: Article[];
  homeConfig?: HomeConfig;
  readerSettings?: ReaderSettings;
  lastSyncedAt?: number;
  hasSynced?: boolean;
  lastClearedAt?: number;
}

export interface SyncAdapter {
  syncFromCloud: (uid: string) => Promise<CloudPullPayload | null>;
  syncToCloud: (
    words: Word[],
    stats: DailyStats,
    settings: AppSettings,
    articles: Article[] | undefined,
    homeConfig: HomeConfig | undefined,
    readerSettings: ReaderSettings | undefined,
    uid: string,
    options?: { expectedLastSyncedAt?: number; forceOverwrite?: boolean }
  ) => Promise<CloudSyncResult>;
  clearCloudWords: (uid: string, options?: { clearBeforeTimestamp?: number }) => Promise<boolean>;
  deleteCloudWordsByIds: (ids: string[], uid: string) => Promise<boolean>;
  upsertCloudWords: (words: Word[], uid: string) => Promise<boolean>;
  saveCloudStats: (stats: DailyStats, uid: string) => Promise<boolean>;
  saveCloudSettings: (settings: AppSettings, uid: string) => Promise<boolean>;
  saveCloudArticles: (articles: Article[], uid: string) => Promise<void>;
  saveCloudHomeConfig: (config: HomeConfig, uid: string) => Promise<void>;
  saveCloudReaderSettings: (settings: ReaderSettings, uid: string) => Promise<void>;
  renameCloudCategory: (
    oldCategory: string,
    newCategory: string,
    affectedWords: Word[],
    uid: string
  ) => Promise<boolean>;
  deleteCloudCategory: (
    category: string,
    affectedWords: Word[],
    uid: string
  ) => Promise<boolean>;
  batchUpdateCloudWordsCategory: (
    affectedWords: Word[],
    newCategory: string | undefined,
    terms: string[] | undefined,
    uid: string
  ) => Promise<boolean>;
  getSyncMeta: (uid: string) => SyncMeta;
  getLastCloudSyncedAt: (uid: string) => number | undefined;
  setLastCloudSyncedAt: (ts: number, uid: string) => void;
  markWordsDirty: (ids: string[], uid: string) => number;
  clearDirtyWords: (
    ids: string[],
    uid: string,
    upTo?: number | Record<string, number>
  ) => void;
  clearDeletedWords: (
    ids: string[],
    uid: string,
    upTo?: number | Record<string, number>
  ) => void;
  clearPendingClearAll: (uid: string, upTo?: number) => void;
  markSettingsDirty: (uid: string) => number;
  clearSettingsDirty: (uid: string, upTo?: number) => void;
  clearStatsDirty: (uid: string, upTo?: number) => void;
  deleteWordMeta: (terms: string[], uid: string) => void;
  saveLocalWords: (words: Word[], uid: string) => void;
  saveLocalStats: (stats: DailyStats, uid: string) => void;
  saveLocalSettings: (settings: AppSettings, uid: string) => void;
  saveLocalArticles: (articles: Article[], uid: string) => void;
  saveLocalHomeConfig: (config: HomeConfig, uid: string) => void;
  saveLocalReaderSettings: (settings: ReaderSettings, uid: string) => void;
  getLocalReaderSettings: (uid: string) => ReaderSettings;
  applyDecay: (words: Word[]) => { updated: Word[]; count: number; decayedWords: Word[] };
  mergeArticles: (
    local: Article[],
    cloud: Article[]
  ) => { merged: Article[]; changed: boolean };
}

export interface PullLocalSnapshot {
  words: Word[];
  stats: DailyStats;
  settings: AppSettings;
  articles: Article[];
  homeConfig?: HomeConfig;
}

export interface PullReconciliationResult {
  ok: boolean;
  mergedWords: Word[];
  mergedStats: DailyStats;
  mergedSettings: AppSettings;
  mergedArticles: Article[];
  mergedHomeConfig?: HomeConfig;
  decayedCount: number;
  cloudError: boolean;
  pendingClearRan: boolean;
  wordIdsDeletedFromCloud: string[];
  wordsPushedCount: number;
}

/**
 * Shared pull + reconcile workflow used by BOTH initial login sync and manual Pull (S-A1, M-A2, M-A4, M-A5).
 * - Never calls clearAllSyncMeta.
 * - Reads live local snapshot & syncMeta AFTER syncFromCloud resolves so offline edits made during pull are preserved.
 * - Clears dirty/tombstone/pendingClear flags ONLY with snapshotted timestamps so concurrent edits survive.
 */
export async function executeCloudPullReconciliation(params: {
  uid: string;
  adapter: SyncAdapter;
  getLocalSnapshot: () => PullLocalSnapshot;
  onApplyLocalState: (state: {
    words: Word[];
    stats: DailyStats;
    settings: AppSettings;
    articles: Article[];
    homeConfig?: HomeConfig;
    readerSettings?: ReaderSettings;
  }) => void;
  isCancelled?: () => boolean;
}): Promise<PullReconciliationResult> {
  const { uid, adapter, getLocalSnapshot, onApplyLocalState, isCancelled } = params;
  const cloudData = await adapter.syncFromCloud(uid);
  if (!cloudData || isCancelled?.()) {
    return {
      ok: false,
      mergedWords: [],
      mergedStats: {},
      mergedSettings: getLocalSnapshot().settings,
      mergedArticles: getLocalSnapshot().articles,
      decayedCount: 0,
      cloudError: false,
      pendingClearRan: false,
      wordIdsDeletedFromCloud: [],
      wordsPushedCount: 0
    };
  }

  const localSnap = getLocalSnapshot();
  const syncMeta = adapter.getSyncMeta(uid);
  const dirtySnapshot = { ...(syncMeta.dirtyWords || {}) };
  const deletedSnapshot = { ...(syncMeta.deletedIds || {}) };
  const pendingClearAt = syncMeta.pendingClearAt;
  const settingsDirtyAt = syncMeta.settingsDirtyAt;
  const statsDirtyAt = syncMeta.statsDirtyAt;

  const rec = reconcileLocalAndCloudData({
    localWords: localSnap.words,
    cloudWords: cloudData.words || [],
    localStats: localSnap.stats,
    cloudStats: cloudData.stats || {},
    localSettings: localSnap.settings,
    cloudSettings: cloudData.settings,
    syncMeta,
    cloudLastSyncedAt: cloudData.lastSyncedAt,
    cloudHasSynced: cloudData.hasSynced,
    cloudLastClearedAt: cloudData.lastClearedAt
  });

  // Remove stale wordMeta for words eliminated by remote delete / clear / tombstone
  const survivingTerms = new Set(rec.mergedWords.map((w) => (w.term || '').trim().toLowerCase()));
  const removedTerms = Array.from(
    new Set(
      localSnap.words
        .map((w) => (w.term || '').trim())
        .filter((t) => t && !survivingTerms.has(t.toLowerCase()))
    )
  );
  if (removedTerms.length > 0) {
    adapter.deleteWordMeta(removedTerms, uid);
  }

  // Apply SRS decay strictly on merged result; upsert ONLY changed/decayed words
  const { updated: finalWords, count: decayedCount, decayedWords } = adapter.applyDecay(rec.mergedWords);

  const pushMap = new Map<string, Word>();
  for (const w of rec.wordsToPush) pushMap.set(w.id, w);
  for (const w of decayedWords) pushMap.set(w.id, w);
  const finalWordsToPush = Array.from(pushMap.values());

  // Merge articles
  let mergedArticles = localSnap.articles;
  let articlesNeedPush = false;
  if (Array.isArray(cloudData.articles)) {
    const artMerge = adapter.mergeArticles(localSnap.articles, cloudData.articles);
    mergedArticles = artMerge.merged;
    const cloudArtIds = new Set(cloudData.articles.map((a) => a.id));
    if (mergedArticles.some((a) => !cloudArtIds.has(a.id))) {
      articlesNeedPush = true;
    }
  }

  const mergedHomeConfig = cloudData.homeConfig || localSnap.homeConfig;

  // Apply local state & persist locally immediately
  onApplyLocalState({
    words: finalWords,
    stats: rec.mergedStats,
    settings: rec.mergedSettings,
    articles: mergedArticles,
    homeConfig: mergedHomeConfig,
    readerSettings: cloudData.readerSettings
  });
  adapter.saveLocalWords(finalWords, uid);
  adapter.saveLocalStats(rec.mergedStats, uid);
  adapter.saveLocalSettings(rec.mergedSettings, uid);
  if (Array.isArray(cloudData.articles)) {
    adapter.saveLocalArticles(mergedArticles, uid);
  }
  if (cloudData.homeConfig) {
    adapter.saveLocalHomeConfig(cloudData.homeConfig, uid);
  }
  if (cloudData.readerSettings) {
    adapter.saveLocalReaderSettings(cloudData.readerSettings, uid);
  }

  if (typeof cloudData.lastSyncedAt === 'number' && cloudData.lastSyncedAt > 0) {
    adapter.setLastCloudSyncedAt(cloudData.lastSyncedAt, uid);
  }

  let cloudError = false;

  // 1. Word cloud mutations in strict order: clear/delete -> upsert -> clear matching dirty/tombstone timestamps
  if (rec.needsCloudClear && pendingClearAt && pendingClearAt > 0) {
    const cleared = await adapter.clearCloudWords(uid, { clearBeforeTimestamp: pendingClearAt });
    if (cleared) {
      adapter.clearPendingClearAll(uid, pendingClearAt);
      if (rec.resolvedDeletedIds.length > 0) {
        adapter.clearDeletedWords(rec.resolvedDeletedIds, uid, deletedSnapshot);
      }
      if (finalWordsToPush.length > 0) {
        const upOk = await adapter.upsertCloudWords(finalWordsToPush, uid);
        if (upOk) {
          adapter.clearDirtyWords(finalWordsToPush.map((w) => w.id), uid, dirtySnapshot);
        } else {
          cloudError = true;
        }
      }
    } else {
      cloudError = true;
    }
  } else {
    if (rec.resolvedDeletedIds.length > 0) {
      adapter.clearDeletedWords(rec.resolvedDeletedIds, uid, deletedSnapshot);
    }
    if (rec.wordIdsToDeleteFromCloud.length > 0) {
      const delOk = await adapter.deleteCloudWordsByIds(rec.wordIdsToDeleteFromCloud, uid);
      if (delOk) {
        adapter.clearDeletedWords(rec.wordIdsToDeleteFromCloud, uid, deletedSnapshot);
      } else {
        cloudError = true;
      }
    }
    if (rec.alreadySyncedDirtyWordIds.length > 0) {
      adapter.clearDirtyWords(rec.alreadySyncedDirtyWordIds, uid, dirtySnapshot);
    }
    if (finalWordsToPush.length > 0) {
      const upOk = await adapter.upsertCloudWords(finalWordsToPush, uid);
      if (upOk) {
        adapter.clearDirtyWords(finalWordsToPush.map((w) => w.id), uid, dirtySnapshot);
      } else {
        cloudError = true;
      }
    }
  }

  // 2. Stats push (only clear statsDirtyAt on confirmed success or when cloud doc genuinely existed)
  if (rec.statsNeedPush) {
    const statsOk = await adapter.saveCloudStats(rec.mergedStats, uid);
    if (statsOk) {
      if (statsDirtyAt !== undefined) adapter.clearStatsDirty(uid, statsDirtyAt);
    } else {
      cloudError = true;
    }
  } else if (cloudData.stats && statsDirtyAt !== undefined) {
    adapter.clearStatsDirty(uid, statsDirtyAt);
  }

  // 3. Settings push (M-A5: never clear settingsDirtyAt when cloud settings doc was missing)
  if (rec.settingsNeedPush) {
    const settingsOk = await adapter.saveCloudSettings(rec.mergedSettings, uid);
    if (settingsOk) {
      if (settingsDirtyAt !== undefined) adapter.clearSettingsDirty(uid, settingsDirtyAt);
    } else {
      cloudError = true;
    }
  } else if (cloudData.settings && settingsDirtyAt !== undefined) {
    adapter.clearSettingsDirty(uid, settingsDirtyAt);
  }

  // 4. Articles push
  if (articlesNeedPush) {
    await adapter.saveCloudArticles(mergedArticles, uid);
  }

  return {
    ok: true,
    mergedWords: finalWords,
    mergedStats: rec.mergedStats,
    mergedSettings: rec.mergedSettings,
    mergedArticles,
    mergedHomeConfig,
    decayedCount,
    cloudError,
    pendingClearRan: Boolean(rec.needsCloudClear && pendingClearAt),
    wordIdsDeletedFromCloud: rec.wordIdsToDeleteFromCloud,
    wordsPushedCount: finalWordsToPush.length
  };
}

/**
 * Conflict-guarded manual push workflow (M-A1, M-A4):
 * - Snapshots syncMeta timestamps before calling syncToCloud with expectedLastSyncedAt.
 * - On conflict, leaves all local dirty/tombstone flags untouched.
 * - On success, clears ONLY snapshotted timestamps so mid-flight edits survive.
 */
export async function executeManualPush(params: {
  uid: string;
  adapter: SyncAdapter;
  words: Word[];
  stats: DailyStats;
  settings: AppSettings;
  articles?: Article[];
  homeConfig?: HomeConfig;
  readerSettings?: ReaderSettings;
  forceOverwrite?: boolean;
}): Promise<CloudSyncResult> {
  const { uid, adapter, words, stats, settings, articles, homeConfig, readerSettings, forceOverwrite } = params;
  const syncMeta = adapter.getSyncMeta(uid);
  const dirtySnapshot = { ...(syncMeta.dirtyWords || {}) };
  const deletedSnapshot = { ...(syncMeta.deletedIds || {}) };
  const pendingClearAt = syncMeta.pendingClearAt;
  const settingsDirtyAt = syncMeta.settingsDirtyAt;
  const statsDirtyAt = syncMeta.statsDirtyAt;
  const expectedLastSyncedAt = forceOverwrite
    ? undefined
    : syncMeta.lastCloudSyncedAt ?? adapter.getLastCloudSyncedAt(uid);

  const res = await adapter.syncToCloud(
    words,
    stats,
    settings,
    articles,
    homeConfig,
    readerSettings,
    uid,
    { expectedLastSyncedAt, forceOverwrite }
  );

  if (res.success) {
    const dirtyIds = Object.keys(dirtySnapshot);
    if (dirtyIds.length > 0) adapter.clearDirtyWords(dirtyIds, uid, dirtySnapshot);
    const deletedIds = Object.keys(deletedSnapshot);
    if (deletedIds.length > 0) adapter.clearDeletedWords(deletedIds, uid, deletedSnapshot);
    if (pendingClearAt !== undefined) adapter.clearPendingClearAll(uid, pendingClearAt);
    if (settingsDirtyAt !== undefined) adapter.clearSettingsDirty(uid, settingsDirtyAt);
    if (statsDirtyAt !== undefined) adapter.clearStatsDirty(uid, statsDirtyAt);
    if (typeof res.lastSyncedAt === 'number' && res.lastSyncedAt > 0) {
      adapter.setLastCloudSyncedAt(res.lastSyncedAt, uid);
    }
  }
  return res;
}

/**
 * Timestamp-safe category handlers (M-A4):
 * Capture dirty timestamps BEFORE cloud awaits so mid-flight edits stay dirty.
 */
export async function executeRenameCategory(params: {
  uid: string;
  adapter: SyncAdapter;
  oldName: string;
  newName: string;
  nextSettings: AppSettings;
  affectedWords: Word[];
}): Promise<{ wordsOk: boolean; settingsOk: boolean }> {
  const { uid, adapter, oldName, newName, nextSettings, affectedWords } = params;
  const settingsTs = adapter.markSettingsDirty(uid);
  const affectedIds = affectedWords.map((w) => w.id);
  const wordsTs = affectedIds.length > 0 ? adapter.markWordsDirty(affectedIds, uid) : 0;

  const [wordsOk, settingsOk] = await Promise.all([
    affectedWords.length > 0
      ? adapter.renameCloudCategory(oldName, newName, affectedWords, uid)
      : Promise.resolve(true),
    adapter.saveCloudSettings(nextSettings, uid)
  ]);

  if (wordsOk && affectedIds.length > 0) adapter.clearDirtyWords(affectedIds, uid, wordsTs);
  if (settingsOk) adapter.clearSettingsDirty(uid, settingsTs);

  return { wordsOk, settingsOk };
}

export async function executeDeleteCategory(params: {
  uid: string;
  adapter: SyncAdapter;
  category: string;
  nextSettings: AppSettings;
  affectedWords: Word[];
}): Promise<{ wordsOk: boolean; settingsOk: boolean }> {
  const { uid, adapter, category, nextSettings, affectedWords } = params;
  const settingsTs = adapter.markSettingsDirty(uid);
  const affectedIds = affectedWords.map((w) => w.id);
  const wordsTs = affectedIds.length > 0 ? adapter.markWordsDirty(affectedIds, uid) : 0;

  const [wordsOk, settingsOk] = await Promise.all([
    affectedWords.length > 0
      ? adapter.deleteCloudCategory(category, affectedWords, uid)
      : Promise.resolve(true),
    adapter.saveCloudSettings(nextSettings, uid)
  ]);

  if (wordsOk && affectedIds.length > 0) adapter.clearDirtyWords(affectedIds, uid, wordsTs);
  if (settingsOk) adapter.clearSettingsDirty(uid, settingsTs);

  return { wordsOk, settingsOk };
}

export async function executeUpdateTermsCategory(params: {
  uid: string;
  adapter: SyncAdapter;
  affectedWords: Word[];
  newCategory: string | undefined;
  terms: string[];
}): Promise<boolean> {
  const { uid, adapter, affectedWords, newCategory, terms } = params;
  const affectedIds = affectedWords.map((w) => w.id);
  if (affectedIds.length === 0) return true;
  const wordsTs = adapter.markWordsDirty(affectedIds, uid);
  const ok = await adapter.batchUpdateCloudWordsCategory(affectedWords, newCategory, terms, uid);
  if (ok) adapter.clearDirtyWords(affectedIds, uid, wordsTs);
  return ok;
}
