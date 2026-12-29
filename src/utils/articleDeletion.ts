import { Article } from '../types';
import { DEFAULT_ARTICLES } from './defaultArticles';

export const DEFAULT_ARTICLE_IDS = new Set<string>(DEFAULT_ARTICLES.map((a) => a.id));

const DELETED_DEFAULTS_PREFIX = 'vocabmin_deleted_default_articles_';

export function getDeletedDefaultArticlesKey(uid?: string): string {
  return `${DELETED_DEFAULTS_PREFIX}${uid || 'guest'}`;
}

export function loadDeletedDefaultArticleIds(uid?: string): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(getDeletedDefaultArticlesKey(uid));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((id): id is string => typeof id === 'string' && DEFAULT_ARTICLE_IDS.has(id))
    );
  } catch {
    return new Set();
  }
}

function saveDeletedDefaultArticleIds(ids: Set<string>, uid?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = getDeletedDefaultArticlesKey(uid);
    if (ids.size === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(Array.from(ids)));
    }
  } catch {}
}

export function addDeletedDefaultArticleId(id: string, uid?: string): Set<string> {
  const current = loadDeletedDefaultArticleIds(uid);
  if (DEFAULT_ARTICLE_IDS.has(id)) {
    current.add(id);
    saveDeletedDefaultArticleIds(current, uid);
  }
  return current;
}

export function clearDeletedDefaultArticleIds(uid?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(getDeletedDefaultArticlesKey(uid));
  } catch {}
}

export function filterDeletedDefaultArticles(
  articles: Article[],
  deletedIds: Set<string>
): Article[] {
  if (!deletedIds || deletedIds.size === 0) return articles;
  return articles.filter((a) => a && a.id && !deletedIds.has(a.id));
}

export function buildRestoredArticles(
  current: Article[],
  defaults: Article[] = DEFAULT_ARTICLES
): { restored: Article[]; restoredCount: number } {
  const existingIds = new Set(current.filter((a) => a && a.id).map((a) => a.id));
  const missing: Article[] = [];
  for (const def of defaults) {
    if (!existingIds.has(def.id)) {
      missing.push({ ...def, savedWordTerms: [...(def.savedWordTerms || [])] });
    }
  }
  if (missing.length === 0) {
    return { restored: current, restoredCount: 0 };
  }
  return {
    restored: [...current, ...missing],
    restoredCount: missing.length
  };
}

export function countMissingDefaultArticles(
  current: Article[],
  defaults: Article[] = DEFAULT_ARTICLES
): number {
  const existingIds = new Set(current.filter((a) => a && a.id).map((a) => a.id));
  return defaults.reduce((acc, def) => acc + (existingIds.has(def.id) ? 0 : 1), 0);
}

export interface MergeArticlesResult {
  merged: Article[];
  changed: boolean;
  cloudIdsToDelete: string[];
}

/**
 * Merges cloud and local articles without resurrecting deleted default/custom articles.
 * - Filters out locally deleted default article tombstones (and queues cloud deletion for any still in cloud).
 * - Skips default articles missing from an authoritative synced cloud snapshot (deleted on another device).
 * - Uses lastSyncedAt + article timestamp to avoid resurrecting custom articles deleted remotely.
 */
export function mergeArticleRecords(
  cloudArticles: Article[] | undefined,
  localArticles: Article[],
  lastSyncedAt?: number,
  options?: { deletedDefaultIds?: Set<string>; cloudHasSynced?: boolean }
): MergeArticlesResult {
  const deletedDefaultIds = options?.deletedDefaultIds;
  const hasCloudSync = Boolean((lastSyncedAt && lastSyncedAt > 0) || options?.cloudHasSynced);

  if (cloudArticles === undefined) {
    const filtered = deletedDefaultIds
      ? filterDeletedDefaultArticles(localArticles, deletedDefaultIds)
      : localArticles;
    return {
      merged: filtered,
      changed: filtered.length !== localArticles.length,
      cloudIdsToDelete: []
    };
  }

  const cloudMap = new Map<string, Article>();
  const cloudIdsToDelete: string[] = [];

  cloudArticles.forEach((a) => {
    if (!a || !a.id) return;
    if (deletedDefaultIds?.has(a.id)) {
      cloudIdsToDelete.push(a.id);
      return;
    }
    cloudMap.set(a.id, a);
  });

  let changed = cloudIdsToDelete.length > 0;
  const mergedMap = new Map<string, Article>(cloudMap);

  localArticles.forEach((localArt) => {
    if (!localArt || !localArt.id) return;
    if (deletedDefaultIds?.has(localArt.id)) {
      changed = true;
      return;
    }

    const cloudArt = cloudMap.get(localArt.id);
    if (!cloudArt) {
      if (DEFAULT_ARTICLE_IDS.has(localArt.id) && hasCloudSync) {
        // Default article missing from synced cloud snapshot -> deleted on another device
        return;
      }
      const idMatch = localArt.id.match(/(\d{13})/);
      const artTs = localArt.lastReadTimestamp || (idMatch ? Number(idMatch[1]) : 0);
      if (lastSyncedAt && lastSyncedAt > 0 && artTs > 0 && artTs <= lastSyncedAt) {
        // Existed before last cloud sync and is missing remotely -> deleted on another device
        return;
      }
      mergedMap.set(localArt.id, localArt);
      changed = true;
    } else {
      const unionTerms = Array.from(
        new Set([...(cloudArt.savedWordTerms || []), ...(localArt.savedWordTerms || [])])
      );
      const localLastRead = localArt.lastReadTimestamp || 0;
      const cloudLastRead = cloudArt.lastReadTimestamp || 0;
      const mergedAnalyses = localArt.sentenceAnalyses
        ? { ...(cloudArt.sentenceAnalyses || {}), ...localArt.sentenceAnalyses }
        : cloudArt.sentenceAnalyses;

      const hasMoreTerms = unionTerms.length > (cloudArt.savedWordTerms || []).length;
      const hasTranslationDiff = Boolean(localArt.translationZh && !cloudArt.translationZh);
      const hasQuizDiff = Boolean(
        localArt.quiz && localArt.quiz.length > 0 && (!cloudArt.quiz || cloudArt.quiz.length === 0)
      );
      const hasVocabDiff = Boolean(
        localArt.keyVocabulary &&
          localArt.keyVocabulary.length > 0 &&
          (!cloudArt.keyVocabulary || cloudArt.keyVocabulary.length === 0)
      );
      const hasGrammarDiff = Boolean(
        localArt.grammarPoints &&
          localArt.grammarPoints.length > 0 &&
          (!cloudArt.grammarPoints || cloudArt.grammarPoints.length === 0)
      );
      const hasAnalysisDiff =
        Boolean(localArt.sentenceAnalyses) &&
        Object.keys(localArt.sentenceAnalyses || {}).some(
          (k) => !cloudArt.sentenceAnalyses || !cloudArt.sentenceAnalyses[k]
        );
      const hasReadDiff =
        localLastRead > cloudLastRead || Boolean(localArt.isRead && !cloudArt.isRead);

      if (
        hasReadDiff ||
        hasMoreTerms ||
        hasTranslationDiff ||
        hasQuizDiff ||
        hasVocabDiff ||
        hasGrammarDiff ||
        hasAnalysisDiff
      ) {
        changed = true;
        mergedMap.set(localArt.id, {
          ...cloudArt,
          translationZh: cloudArt.translationZh || localArt.translationZh,
          quiz: cloudArt.quiz && cloudArt.quiz.length > 0 ? cloudArt.quiz : localArt.quiz,
          keyVocabulary:
            cloudArt.keyVocabulary && cloudArt.keyVocabulary.length > 0
              ? cloudArt.keyVocabulary
              : localArt.keyVocabulary,
          grammarPoints:
            cloudArt.grammarPoints && cloudArt.grammarPoints.length > 0
              ? cloudArt.grammarPoints
              : localArt.grammarPoints,
          sentenceAnalyses: mergedAnalyses,
          savedWordTerms: unionTerms,
          isRead: Boolean(cloudArt.isRead || localArt.isRead),
          lastReadTimestamp: Math.max(cloudLastRead, localLastRead) || undefined
        });
      }
    }
  });

  return { merged: Array.from(mergedMap.values()), changed, cloudIdsToDelete };
}
