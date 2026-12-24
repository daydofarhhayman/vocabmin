import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { buildClozeRegex } from './src/utils/cloze.ts';
import {
  BASIC_EVERYDAY_WORDS,
  buildMerriamWebsterFallbackSourceLabel,
  classifyMerriamWebsterHttpResponse,
  filterExtractedVocabularyWithMeta,
  normalizeApiKeyValue,
  normalizeGrammarTermsDeep,
  normalizePosTagServer,
  normalizeTaiwanGrammarTerms,
  parseAiJson,
  parseJsonSafe,
  pickPrimaryMwFailureReason,
  postProcessQuizCoachQuestions,
  redactSecretFromText,
  resolveWordAllMeaningsStatus,
  sanitizeChineseDef,
  sanitizeReadingQuizQuestions,
  sanitizeSmartCategorizeGroups,
  validateWritingClinicResult,
  type MerriamWebsterEdition,
  type MerriamWebsterFailureReason
} from './src/utils/serverHelpers.ts';

function getKeyFingerprint(mwKey?: string, aiKey?: string): string {
  const mw = (mwKey || '').trim();
  const ai = (aiKey || '').trim();
  const mwPart = mw ? crypto.createHash('sha256').update(mw).digest('hex').slice(0, 8) : 'env';
  const aiPart = ai ? crypto.createHash('sha256').update(ai).digest('hex').slice(0, 8) : 'env';
  return `${mwPart}:${aiPart}`;
}

function createRequestAbortController(res: any): AbortController {
  const controller = new AbortController();
  if (res && typeof res.on === 'function') {
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
  }
  return controller;
}

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(express.json({ limit: '10mb' }));

// Initialize GoogleGenAI
const getAIClient = (customKey?: string) => {
  const apiKey = customKey || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

// Comprehensive Gemini API Error Parser
export interface ParsedAIError {
  userMessage: string;
  statusCode: number;
  reason: string;
  details: string;
  suggestion: string;
}

export function parseGeminiApiError(error: any): ParsedAIError {
  const rawMsg = error?.message || String(error || '');
  const fallbackDetails = (error as any)?.fallbackDetails;
  let parsedJson: any = null;
  try {
    parsedJson = JSON.parse(rawMsg);
  } catch {
    const jsonMatch = rawMsg.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsedJson = JSON.parse(jsonMatch[0]);
      } catch {}
    }
  }

  const inner = parsedJson?.error || parsedJson || {};
  const statusNumber = inner?.code || error?.status || error?.statusCode || 500;
  const statusStr = String(inner?.status || '');
  const innerMsg = String(inner?.message || rawMsg);
  const detailsArray = Array.isArray(inner?.details) ? inner.details : [];
  const reasonCode = detailsArray[0]?.reason || statusStr || '';

  const fullDetails = fallbackDetails
    ? `${innerMsg}\n\n【模型調度診斷記錄】:\n${fallbackDetails}`
    : innerMsg;

  // 1. API Key Invalid
  if (
    reasonCode === 'API_KEY_INVALID' ||
    innerMsg.includes('API key not valid') ||
    innerMsg.includes('API_KEY_INVALID') ||
    (statusNumber === 400 && innerMsg.toLowerCase().includes('api key'))
  ) {
    return {
      statusCode: 400,
      reason: 'API_KEY_INVALID',
      userMessage: 'Google Gemini API 金鑰無效或不正確',
      details: fullDetails,
      suggestion: '請前往右上角「設定 > 雲端同步與帳號」檢查並重新輸入有效的 Google Gemini API Key。'
    };
  }

  // 2. Permission Denied / Billing
  if (
    statusNumber === 403 ||
    statusStr === 'PERMISSION_DENIED' ||
    innerMsg.includes('PERMISSION_DENIED')
  ) {
    return {
      statusCode: 403,
      reason: 'PERMISSION_DENIED',
      userMessage: 'Gemini API 存取權限不足或所在地區受限',
      details: fullDetails,
      suggestion: '請確認您的 Google AI Studio 帳號已啟用 Generative Language API，且未受到地區或組織存取限制。'
    };
  }

  // 3. Quota Exceeded / Rate Limit
  if (
    statusNumber === 429 ||
    statusStr === 'RESOURCE_EXHAUSTED' ||
    innerMsg.includes('429') ||
    innerMsg.includes('RESOURCE_EXHAUSTED') ||
    innerMsg.includes('Quota exceeded') ||
    innerMsg.toLowerCase().includes('quota')
  ) {
    return {
      statusCode: 429,
      reason: 'RESOURCE_EXHAUSTED',
      userMessage: 'Google AI 請求配額已達頻率上限 (Rate Limit)',
      details: fullDetails,
      suggestion: 'Google 免費版 API 每分鐘有 15 次請求上限。請稍候 10~20 秒後再次嘗試，或於「設定」中更換為個人的付費/專屬 API Key。'
    };
  }

  // 4. Model Not Found
  if (
    statusNumber === 404 ||
    statusStr === 'NOT_FOUND' ||
    innerMsg.includes('not found') ||
    innerMsg.includes('NOT_FOUND')
  ) {
    return {
      statusCode: 404,
      reason: 'MODEL_NOT_FOUND',
      userMessage: '指定的 Gemini AI 模型不存在或已停止維護',
      details: fullDetails,
      suggestion: '系統已自動嘗試 gemini-3.5-flash / gemini-3.8-flash 等官方穩定模型均未回應。請稍後重試，或於「設定」中檢查您的 API Key 權限。'
    };
  }

  // 5. Server Unavailable / High Demand
  if (
    statusNumber === 503 ||
    statusStr === 'UNAVAILABLE' ||
    innerMsg.includes('UNAVAILABLE') ||
    innerMsg.includes('high demand')
  ) {
    return {
      statusCode: 503,
      reason: 'UNAVAILABLE',
      userMessage: 'Google 官方 AI 伺服器節點短暫高負載',
      details: fullDetails,
      suggestion: 'Google 伺服器忙碌中，請間隔 5~10 秒後點擊重試。'
    };
  }

  // 6. Client Abort / Timeout / Network Connection Error
  if (error?.name === 'AbortError' || innerMsg.includes('aborted')) {
    return {
      statusCode: 499,
      reason: 'ABORTED',
      userMessage: '請求已取消',
      details: fullDetails,
      suggestion: ''
    };
  }
  if (
    innerMsg.includes('timed out') ||
    innerMsg.includes('timeout') ||
    innerMsg.includes('fetch failed') ||
    innerMsg.includes('ENOTFOUND') ||
    innerMsg.includes('ETIMEDOUT') ||
    innerMsg.includes('ECONNREFUSED')
  ) {
    const isTimeout = innerMsg.includes('timed out') || innerMsg.includes('timeout') || innerMsg.includes('ETIMEDOUT');
    return {
      statusCode: 504,
      reason: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      userMessage: isTimeout ? 'AI 回應逾時，請稍後重試' : '無法連線至 Google Gemini 官方伺服器',
      details: fullDetails,
      suggestion: isTimeout
        ? '模型處理時間過長，請稍候重試或簡化輸入內容。'
        : '請檢查伺服器主機的網際網路連線或 Proxy/VPN 設定是否正常。'
    };
  }

  // 7. General Fallback with real error details
  return {
    statusCode: typeof statusNumber === 'number' && statusNumber >= 400 && statusNumber < 600 ? statusNumber : 500,
    reason: reasonCode || 'UNKNOWN_ERROR',
    userMessage: 'AI 助手在處理您的請求時發生錯誤',
    details: fullDetails,
    suggestion: '請稍候重試。若問題持續發生，請於「設定」中檢查您的 API Key 設定。'
  };
}

// Helper: Try official models with single-pass fallback, hard timeout, total deadline, abort signal, and non-empty check
async function generateWithModelFallback(
  ai: GoogleGenAI,
  config: any,
  contents: any,
  preferredModels = [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite'
  ],
  timeoutMs = 18000,
  options?: { signal?: AbortSignal; totalDeadlineMs?: number }
) {
  const signal = options?.signal;
  const totalDeadlineMs = options?.totalDeadlineMs ?? 32000;
  const deadlineAt = Date.now() + totalDeadlineMs;
  let lastError: any = null;
  let quotaExhaustedError: any = null;
  let quotaHitCount = 0;
  const attemptedLog: string[] = [];

  const createAbortError = () => {
    const e = new Error('Request aborted by client');
    e.name = 'AbortError';
    return e;
  };

  const runWithTimeout = async (model: string, reqConfig: any, attemptTimeoutMs: number) => {
    if (signal?.aborted) throw createAbortError();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;
    const attemptController = new AbortController();
    try {
      const effectiveConfig: any = { ...(reqConfig || {}), abortSignal: attemptController.signal };
      if (model.includes('gemini-3.8')) {
        if (effectiveConfig.thinkingConfig === undefined) {
          effectiveConfig.thinkingConfig = { thinkingLevel: 'LOW' };
        }
      } else {
        // Avoid sending gemini-3.8-specific thinkingConfig to lite models that may reject it
        delete effectiveConfig.thinkingConfig;
      }

      const abortOrTimeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          attemptController.abort();
          reject(new Error(`Request timed out after ${attemptTimeoutMs}ms (${model})`));
        }, Math.max(1000, attemptTimeoutMs));
        if (signal) {
          onAbort = () => {
            attemptController.abort();
            reject(createAbortError());
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }
      });
      return await Promise.race([
        ai.models.generateContent({
          model,
          contents,
          config: effectiveConfig
        }),
        abortOrTimeoutPromise
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    }
  };

  for (const model of preferredModels) {
    if (signal?.aborted) throw createAbortError();
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 1500) {
      lastError = lastError || new Error(`Request timed out after ${totalDeadlineMs}ms`);
      break;
    }

    const attemptTimeout = Math.min(timeoutMs, remainingMs);
    try {
      const response = await runWithTimeout(model, config, attemptTimeout);
      const rawText = typeof response?.text === 'string' ? response.text.trim() : '';
      if (rawText.length > 0) {
        console.log(`[Gemini Fallback] Successfully generated content using model: ${model}`);
        return response;
      }
      throw new Error(`Empty response from ${model}`);
    } catch (err: any) {
      if (signal?.aborted || err?.name === 'AbortError') {
        throw createAbortError();
      }
      lastError = err;
      const errMsg = err?.message || String(err);
      attemptedLog.push(`[${model}]: ${errMsg}`);
      console.warn(`[Gemini Fallback] Model ${model} failed:`, errMsg);

      // If API key is invalid or permission denied, abort immediately
      if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('API key not valid') || errMsg.includes('PERMISSION_DENIED')) {
        throw err;
      }

      const is429 =
        errMsg.includes('429') ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.includes('Quota exceeded') ||
        errMsg.toLowerCase().includes('quota');
      if (is429) {
        quotaExhaustedError = quotaExhaustedError || err;
        quotaHitCount += 1;
        // Try at most one lite fallback if primary hit rate limit, then stop immediately
        if (quotaHitCount >= 2 || model.includes('lite')) {
          break;
        }
        continue;
      }

      // If schema or thinkingConfig invalid (400), retry once on the same model stripping ONLY the offending option
      const lowerErr = errMsg.toLowerCase();
      const isThinkingErr = lowerErr.includes('thinking');
      const isSchemaErr =
        lowerErr.includes('schema') ||
        lowerErr.includes('propertyordering') ||
        (lowerErr.includes('invalid_argument') && !isThinkingErr);
      if (
        (isThinkingErr || isSchemaErr) &&
        (config?.responseSchema || config?.thinkingConfig || model.includes('gemini-3.8'))
      ) {
        const retryRemainingMs = deadlineAt - Date.now();
        if (retryRemainingMs > 1500) {
          try {
            console.warn(
              `[Gemini Fallback] Retrying ${model} (stripThinking=${isThinkingErr}, stripSchema=${isSchemaErr})...`
            );
            const fallbackConfig = { ...(config || {}) };
            if (isThinkingErr) delete fallbackConfig.thinkingConfig;
            if (isSchemaErr) delete fallbackConfig.responseSchema;
            const fallbackRes = await runWithTimeout(
              model,
              fallbackConfig,
              Math.min(timeoutMs, retryRemainingMs)
            );
            const fallbackRawText = typeof fallbackRes?.text === 'string' ? fallbackRes.text.trim() : '';
            if (fallbackRawText.length > 0) return fallbackRes;
            attemptedLog.push(`[${model} retry]: Empty response`);
          } catch (schemaErr: any) {
            if (signal?.aborted || schemaErr?.name === 'AbortError') throw createAbortError();
            attemptedLog.push(`[${model} schema-fallback]: ${schemaErr?.message || String(schemaErr)}`);
          }
        }
      }
    }
  }

  // Prioritize Quota Exhausted error if any model hit 429 so quota limit is not masked
  const errorToThrow = quotaExhaustedError || lastError || new Error('所有可用 Gemini 模型皆無回應，請稍後重試。');
  if (attemptedLog.length > 0) {
    (errorToThrow as any).fallbackDetails = attemptedLog.join('\n');
  }
  throw errorToThrow;
}

// Helper: Validate that a Traditional Chinese definition is genuine and not a raw/placeholder token
function isValidChineseDef(def: string | undefined, word: string): boolean {
  if (!def) return false;
  const trimmed = def.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  const wLower = word.trim().toLowerCase();
  if (
    lower === wLower ||
    trimmed === `【${word.trim()}】` ||
    trimmed === `【${wLower}】` ||
    /^【[a-zA-Z0-9\s'-]+】$/.test(trimmed)
  ) {
    return false;
  }
  return true;
}

// Bounded cache helpers with TTL (short TTL for typo/invalid/empty negative entries)
function setCacheWithLimit<K, V>(map: Map<K, V>, key: K, val: V, maxEntries = 500): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, val);
}

const SHORT_CACHE_TTL_MS = 5 * 60 * 1000;
const LONG_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface TtlCacheEntry<T> {
  value: T;
  expiresAt: number;
}

function getCacheWithTtl<K, V>(map: Map<K, TtlCacheEntry<V> | V>, key: K): V | undefined {
  const raw = map.get(key) as any;
  if (raw === undefined) return undefined;
  if (raw && typeof raw === 'object' && 'expiresAt' in raw && 'value' in raw) {
    if (Date.now() > raw.expiresAt) {
      map.delete(key);
      return undefined;
    }
    return raw.value as V;
  }
  return raw as V;
}

function setCacheWithTtl<K, V>(
  map: Map<K, any>,
  key: K,
  value: V,
  ttlMs: number = LONG_CACHE_TTL_MS,
  maxEntries = 500
): void {
  setCacheWithLimit(map, key, { value, expiresAt: Date.now() + ttlMs }, maxEntries);
}

function combineAbortSignal(signal?: AbortSignal, timeoutMs = 4500): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Request aborted');
    err.name = 'AbortError';
    throw err;
  }
}

// Bounded TTL cache for fast keyless Free Dictionary phonetic lookups
const freeDictPhoneticCache = new Map<string, TtlCacheEntry<string>>();
async function fetchFreeDictionaryPhonetic(word: string, signal?: AbortSignal): Promise<string> {
  throwIfAborted(signal);
  const clean = (word || '').trim().toLowerCase();
  if (!clean || !/^[a-zA-Z][a-zA-Z\s'-]{0,40}$/.test(clean) || clean.includes(' ')) return '';
  const cached = getCacheWithTtl<string, string>(freeDictPhoneticCache, clean);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`,
      { signal: combineAbortSignal(signal, 2000) }
    );
    if (!res.ok) {
      setCacheWithTtl(freeDictPhoneticCache, clean, '', SHORT_CACHE_TTL_MS);
      return '';
    }
    const data = await res.json();
    const phonetic =
      Array.isArray(data) && data[0]
        ? String(data[0].phonetic || data[0].phonetics?.find((p: any) => p?.text)?.text || '').trim()
        : '';
    setCacheWithTtl(freeDictPhoneticCache, clean, phonetic, phonetic ? LONG_CACHE_TTL_MS : SHORT_CACHE_TTL_MS);
    return phonetic;
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') throwIfAborted(signal);
    return '';
  }
}

// Helper: Reliable bilingual word details lookup (Google Translate + Datamuse linguistic dictionary)
// Ensures that Traditional Chinese definition, English definition, and POS are ALWAYS accurately populated,
// even if AI quota is exhausted, key is not provided, or AI service is temporarily unavailable.
async function fetchBilingualWordDetails(
  cleanWord: string,
  contextSentence?: string,
  signal?: AbortSignal
): Promise<{
  term: string;
  pos: string;
  def: string;
  defEn: string;
  phonetic: string;
  ex: string;
  exZh: string;
}> {
  throwIfAborted(signal);
  let defZh = '';
  let defEn = '';
  let pos = 'n.';
  let phonetic = '';
  let ex = '';
  let exZh = '';

  try {
    const transUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&dt=bd&dt=md&q=${encodeURIComponent(cleanWord)}`;
    const res = await fetch(transUrl, {
      signal: combineAbortSignal(signal, 4500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (res.ok) {
      const data = await res.json();
      defZh = data[0]?.[0]?.[0] || '';

      if (Array.isArray(data[12])) {
        for (const group of data[12]) {
          if (group[0]) {
            const p = String(group[0]).toLowerCase();
            if (p.includes('adverb')) pos = 'adv.';
            else if (p.includes('adjective')) pos = 'adj.';
            else if (p.includes('phrasal') || p.includes('preposition') || p.includes('phrase') || p.includes('idiom')) pos = 'phr.';
            else if (p.includes('pronoun')) pos = 'other';
            else if (p.includes('verb')) pos = 'v.';
            else if (p.includes('noun')) pos = 'n.';
          }
          if (Array.isArray(group[1]) && group[1][0] && group[1][0][0]) {
            defEn = String(group[1][0][0]).trim();
            break;
          }
        }
      }

      if (pos === 'n.' && Array.isArray(data[1]) && data[1][0] && data[1][0][0]) {
        const p = String(data[1][0][0]).toLowerCase();
        if (p.includes('adverb')) pos = 'adv.';
        else if (p.includes('adjective')) pos = 'adj.';
        else if (p.includes('verb')) pos = 'v.';
      }
    }
  } catch (e: any) {
    if (signal?.aborted || e?.name === 'AbortError') throwIfAborted(signal);
    console.warn('Translate lookup fallback error:', e);
  }

  // If defEn is still empty, query Datamuse linguistic dictionary API
  if (!defEn) {
    const candidateWords = [cleanWord];
    if (cleanWord.endsWith('men')) candidateWords.push(cleanWord.slice(0, -3) + 'man');
    if (cleanWord.endsWith('ies')) candidateWords.push(cleanWord.slice(0, -3) + 'y');
    if (cleanWord.endsWith('es')) candidateWords.push(cleanWord.slice(0, -2));
    if (cleanWord.endsWith('s')) candidateWords.push(cleanWord.slice(0, -1));
    if (cleanWord.endsWith('ed')) candidateWords.push(cleanWord.slice(0, -2), cleanWord.slice(0, -1));
    if (cleanWord.endsWith('ing')) candidateWords.push(cleanWord.slice(0, -3), cleanWord.slice(0, -3) + 'e');

    for (const targetWord of candidateWords) {
      throwIfAborted(signal);
      if (defEn) break;
      try {
        const dmRes = await fetch(`https://api.datamuse.com/words?sp=${encodeURIComponent(targetWord)}&md=d`, {
          signal: combineAbortSignal(signal, 4500),
          headers: {
            'User-Agent': 'Mozilla/5.0'
          }
        });
        if (dmRes.ok) {
          const dmData = await dmRes.json();
          if (Array.isArray(dmData) && dmData[0]?.defs && Array.isArray(dmData[0].defs)) {
            const firstDef = dmData[0].defs[0];
            if (firstDef) {
              const parts = firstDef.split('\t');
              if (parts.length > 1) {
                const dmPos = parts[0];
                if (dmPos === 'n') pos = 'n.';
                else if (dmPos === 'v') pos = 'v.';
                else if (dmPos === 'adj') pos = 'adj.';
                else if (dmPos === 'adv') pos = 'adv.';
                defEn = parts.slice(1).join(' ').trim();
              } else {
                defEn = firstDef.trim();
              }
              if (targetWord !== cleanWord && defEn) {
                defEn = `(plural or form of ${targetWord}) ${defEn}`;
              }
            }
          }
        }
      } catch (e: any) {
        if (signal?.aborted || e?.name === 'AbortError') throwIfAborted(signal);
        console.warn('Datamuse lookup error:', e);
      }
    }
  }

  // Ensure defZh is not simply the raw English word itself
  if (!defZh || defZh.trim().toLowerCase() === cleanWord.toLowerCase()) {
    throwIfAborted(signal);
    try {
      const simpleTrans = await fetch(
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(cleanWord)}`,
        { signal: combineAbortSignal(signal, 4500) }
      );
      if (simpleTrans.ok) {
        const simpleData = await simpleTrans.json();
        const translated = simpleData[0]?.[0]?.[0] || '';
        if (translated && translated.toLowerCase() !== cleanWord.toLowerCase()) {
          defZh = translated;
        }
      }
    } catch (e: any) {
      if (signal?.aborted || e?.name === 'AbortError') throwIfAborted(signal);
    }
  }

  // Contextual example sentence
  if (contextSentence && contextSentence.trim().length > 10) {
    const s = contextSentence.trim();
    if (s.length <= 160) {
      ex = s;
    } else {
      const sentences = s.split(/(?<=[.!?])\s+/);
      const escapedWord = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matched = sentences.find((sub) => new RegExp(`\\b${escapedWord}\\b`, 'i').test(sub));
      ex = matched && matched.length <= 160 ? matched : s.slice(0, 140) + '...';
    }
  } else {
    ex = `The word "${cleanWord}" is commonly used in English conversations and reading.`;
  }

  // Translate example sentence to Traditional Chinese
  if (ex) {
    throwIfAborted(signal);
    try {
      const exRes = await fetch(
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(ex)}`,
        { signal: combineAbortSignal(signal, 4500) }
      );
      if (exRes.ok) {
        const exData = await exRes.json();
        exZh = exData[0]?.[0]?.[0] || '';
      }
    } catch (e: any) {
      if (signal?.aborted || e?.name === 'AbortError') throwIfAborted(signal);
    }
  }

  if (!phonetic) {
    throwIfAborted(signal);
    phonetic = await fetchFreeDictionaryPhonetic(cleanWord, signal);
  }

  return {
    term: cleanWord,
    pos: pos || 'n.',
    def: isValidChineseDef(defZh, cleanWord) ? sanitizeChineseDef(defZh) : '',
    defEn: defEn || `Definition and usage for "${cleanWord}" in context.`,
    phonetic,
    ex: ex || `This is an example sentence using ${cleanWord}.`,
    exZh: sanitizeChineseDef(exZh || '')
  };
}

// Helper: Enrich missing Traditional Chinese definitions (def), English definitions (defEn), and example sentences (ex)
async function enrichWordsWithEnglishDefinitions(
  ai: GoogleGenAI,
  words: any[],
  signal?: AbortSignal
) {
  if (!words || words.length === 0) return [];
  try {
    const wordList = words.map((w) => ({
      ...w,
      id: w.id,
      term: w.term,
      pos: w.pos || 'n.',
      def: w.def || '',
      defEn: w.defEn || '',
      ex: w.ex || '',
      level: w.level !== undefined ? w.level : 0
    }));

    const itemsNeedingEnrichment = wordList.filter(
      (w) => !w.def?.trim() || !w.defEn?.trim() || !w.ex?.trim()
    );
    if (itemsNeedingEnrichment.length === 0) return wordList;

    const prompt = `For each English vocabulary entry below, fill in any missing fields while respecting existing non-empty fields:
- "def": concise, natural Taiwan Traditional Chinese definition (繁體中文釋義)
- "defEn": clear, authentic English learner definition
- "ex": natural modern English example sentence (10-16 words) demonstrating the word in that part of speech
Preserve the exact "id" (if provided) and "term" for each entry. Return JSON array:
${JSON.stringify(
      itemsNeedingEnrichment.map((w) => ({
        id: w.id || '',
        term: w.term,
        pos: w.pos,
        def: w.def,
        defEn: w.defEn,
        ex: w.ex
      }))
    )}`;

    const response = await generateWithModelFallback(
      ai,
      {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              term: { type: Type.STRING },
              def: { type: Type.STRING },
              defEn: { type: Type.STRING },
              ex: { type: Type.STRING }
            },
            required: ['term', 'def', 'defEn', 'ex']
          }
        }
      },
      prompt,
      undefined,
      18000,
      { signal, totalDeadlineMs: 28000 }
    );

    const parsedResult = parseAiJson<any[]>(response);
    const parsed = parsedResult.ok ? parsedResult.data : [];
    const byIdMap = new Map<string, any>();
    const byTermMap = new Map<string, any>();
    if (Array.isArray(parsed)) {
      parsed.forEach((item: any) => {
        if (item?.id) byIdMap.set(String(item.id), item);
        if (item?.term) byTermMap.set(item.term.trim().toLowerCase(), item);
      });
    }

    return wordList.map((w) => {
      const match = (w.id && byIdMap.get(String(w.id))) || byTermMap.get(w.term.trim().toLowerCase());
      if (!match) return w;
      return {
        ...w,
        def: w.def?.trim() ? w.def : (match.def || '').trim(),
        defEn: w.defEn?.trim() ? w.defEn : (match.defEn || '').trim(),
        ex: w.ex?.trim() ? w.ex : (match.ex || '').trim()
      };
    });
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') {
      throw err;
    }
    console.error('Failed to enrich word library fields:', err);
    return words;
  }
}

// Helper: Validate external URL to prevent SSRF against private/loopback networks
function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Helper: Fetch and extract clean article text from external URL
async function fetchExternalUrlContent(url: string): Promise<{ title: string; text: string } | null> {
  try {
    if (!isSafeExternalUrl(url)) {
      console.warn('Blocked unsafe external URL:', url);
      return null;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8500);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/[\r\n\t]+/g, ' ').trim() : '';

    let clean = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, ' ')
      .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, ' ')
      .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, ' ');

    const pMatches = clean.match(/<p[^>]*>([\s\S]*?)<\/p>/gi);
    let extractedText = '';
    if (pMatches && pMatches.length > 0) {
      extractedText = pMatches
        .map((p) => p.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 25)
        .slice(0, 60)
        .join('\n\n');
    }
    if (!extractedText || extractedText.length < 100) {
      extractedText = clean.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 15000);
    }
    return { title, text: extractedText };
  } catch (e) {
    console.warn('Failed to fetch external URL directly:', e);
    return null;
  }
}

// ============================================================================
// VocabMin Next-Gen AI Assistant Engine (Task-Isolated, Zero-Hallucination)
// ============================================================================

function buildCleanContextualGrounding(
  screenContext: any,
  currentArticle: any,
  topLevelWordsSummary: any[] = []
): string {
  const parts: string[] = [];

  if (screenContext) {
    const tabLabels: Record<string, string> = {
      home: '首頁概覽',
      review: 'SRS 間隔重複複習測驗',
      quiz: '多模式隨堂測驗',
      reader: screenContext.isReadingArticle ? '沉浸式雙語文章閱讀' : '文章書架列表',
      list: '個人單字庫管理',
      ai: 'VocabMin AI 語言學習工作台'
    };
    const statsLine = [
      screenContext.currentTab ? `當前畫面：${tabLabels[screenContext.currentTab] || screenContext.currentTab}` : '',
      screenContext.totalWordsCount !== undefined ? `不重複單字總數：${screenContext.totalWordsCount} 個` : '',
      screenContext.totalDefinitionsCount !== undefined ? `詞條釋義總筆數：${screenContext.totalDefinitionsCount} 筆` : '',
      screenContext.dueWordsCount !== undefined ? `待複習：${screenContext.dueWordsCount} 個` : '',
      screenContext.totalArticlesCount !== undefined ? `收錄文章：${screenContext.totalArticlesCount} 篇` : '',
      screenContext.dailyStreak !== undefined ? `連續學習：${screenContext.dailyStreak} 天` : ''
    ]
      .filter(Boolean)
      .join(' ｜ ');

    if (statsLine) {
      parts.push(`【使用者目前學習狀態（準確統計數據，回答數量/進度問題時請直接引用）】\n${statsLine}`);
    }

    if (screenContext.levelDistribution && typeof screenContext.levelDistribution === 'object') {
      const ld = screenContext.levelDistribution;
      const distText = [
        ld.level0 !== undefined ? `Lv.0 新單字: ${ld.level0}` : '',
        ld.level1 !== undefined ? `Lv.1 學習中: ${ld.level1}` : '',
        ld.level2 !== undefined ? `Lv.2 熟悉: ${ld.level2}` : '',
        ld.level3 !== undefined ? `Lv.3 已精通: ${ld.level3}` : ''
      ]
        .filter(Boolean)
        .join(' ｜ ');
      if (distText) {
        parts.push(`【熟練度分布】\n${distText}`);
      }
    }

    if (screenContext.categoryBreakdown && typeof screenContext.categoryBreakdown === 'object') {
      const entries = Object.entries(screenContext.categoryBreakdown as Record<string, number>)
        .filter(([, count]) => typeof count === 'number' && count > 0)
        .map(([cat, count]) => `${cat}: ${count}`);
      if (entries.length > 0) {
        parts.push(`【各分類單字分布】\n${entries.join('、')}`);
      }
    }

    if (Array.isArray(screenContext.allCategories) && screenContext.allCategories.length > 0) {
      parts.push(`【現有自訂分類】\n${screenContext.allCategories.join('、')}`);
    }

    const activeQ = screenContext.activeStudyQuestion;
    const hideTargetTermFromSummary =
      Boolean(activeQ && !activeQ.isAnswered && typeof activeQ.term === 'string' && activeQ.term.trim());
    const maskedTargetLower = hideTargetTermFromSummary ? activeQ.term.trim().toLowerCase() : '';

    const wordsSummarySource =
      Array.isArray(topLevelWordsSummary) && topLevelWordsSummary.length > 0
        ? topLevelWordsSummary
        : Array.isArray(screenContext.existingWordsSummary)
        ? screenContext.existingWordsSummary
        : [];
    if (wordsSummarySource.length > 0) {
      const formattedWords = wordsSummarySource
        .slice(0, 200)
        .filter((w: any) => {
          if (!maskedTargetLower) return true;
          if (typeof w === 'string') {
            return !w.trim().toLowerCase().startsWith(maskedTargetLower);
          }
          return String(w?.term || '').trim().toLowerCase() !== maskedTargetLower;
        })
        .map((w: any) => {
          if (typeof w === 'string') return w;
          const posStr = w.pos ? `(${w.pos})` : '';
          const defStr = w.def ? `: ${String(w.def).slice(0, 40)}` : '';
          const catStr = w.category ? ` [${w.category}]` : '';
          const lvStr = w.level !== undefined ? ` Lv.${w.level}` : '';
          return `${w.term || ''}${posStr}${defStr}${catStr}${lvStr}`.trim();
        })
        .filter(Boolean);
      if (formattedWords.length > 0) {
        parts.push(
          `【使用者字庫單字摘要（共附上 ${formattedWords.length} 筆代表性詞條）】\n${formattedWords.join('；')}`
        );
      }
    }

    // Active Quiz / Review Question Grounding (anti-spoiler enforced across ALL modes when unanswered)
    if (activeQ) {
      const q = activeQ;
      const isUnanswered = !q.isAnswered;
      const isCloze = q.mode === 'cloze';
      const modeLabel =
        q.mode === 'speedQuiz'
          ? '首頁「單字即時速測」小工具'
          : isCloze
          ? '例句挖空測驗'
          : '選擇題複習';
      let safeSentence = typeof q.sentence === 'string' ? q.sentence.trim() : '';
      if (safeSentence && isUnanswered && q.term && q.term.trim()) {
        // Always redact target word (and inflections) in unanswered cloze/quiz sentences
        safeSentence = safeSentence.replace(buildClozeRegex(q.term.trim()), '______');
      }
      const targetLine = isUnanswered && isCloze
        ? `- 目標單字：[尚未作答，已遮蔽答案單字] (${q.pos || 'n.'})`
        : `- 目標單字：${q.term} (${q.pos || 'n.'})${
            isUnanswered
              ? '（使用者尚未作答，已遮蔽釋義，嚴禁直接揭露正確選項或答案！）'
              : ` — ${q.def || ''}${q.defEn ? ` / ${q.defEn}` : ''}`
          }`;
      const optionsLine =
        !isUnanswered || !isCloze
          ? Array.isArray(q.options) && q.options.length > 0
            ? `- 選項：[${q.options.join(', ')}]`
            : ''
          : '';
      parts.push(
        [
          `【使用者當前畫面上的測驗題目（若使用者詢問「這題」、「為什麼」、「這個字」，即指以下內容）】`,
          `- 題目來源：${modeLabel}`,
          targetLine,
          safeSentence ? `- 題目原句："${safeSentence}"` : '',
          optionsLine,
          `- 作答狀態：${
            q.isAnswered
              ? `已作答（選擇 "${q.userAnswer || ''}"，${q.isCorrect ? '答對' : '答錯'}）`
              : '尚未作答（請僅提供語境線索、字根提示或辨析思路，嚴禁直接說出正確選項或答案！）'
          }`
        ]
          .filter(Boolean)
          .join('\n')
      );
    }

    // Active Inspected Word Grounding
    if (screenContext.activeInspectedWord) {
      parts.push(
        `【使用者當前正開啟檢視的目標單字】：「${screenContext.activeInspectedWord}」（若使用者詢問「這個單字」或要求造句、辨析，請直接針對此單字回答）`
      );
    }
  }

  // Active Reading Article Grounding
  if (currentArticle && currentArticle.title) {
    parts.push(
      [
        `【使用者當前正在閱讀的文章（若使用者詢問文章大意、作者、出處、段落文法或挑出難字，請 100% 根據此文回答，嚴禁憑空捏造）】`,
        `- 標題：《${currentArticle.title}》 (CEFR ${currentArticle.level || 'B2'} / ${currentArticle.category || 'General'})`,
        currentArticle.subtitle ? `- 副標題：${currentArticle.subtitle}` : '',
        currentArticle.author ? `- 作者：${currentArticle.author}` : '',
        currentArticle.source ? `- 出處／來源：${currentArticle.source}` : '',
        currentArticle.summary ? `- 摘要：${currentArticle.summary}` : '',
        `- 英文正文：\n${String(currentArticle.content || '').slice(0, 18000)}`
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  return parts.join('\n\n');
}

async function handleAIAssistantRequest(req: any, res: any) {
  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });
  try {
    const {
      mode = 'tutor',
      messages = [],
      userPrompt = '',
      targetWord = '',
      contextSentence = '',
      writingText = '',
      writingGoal = 'general',
      workshopTopic = '',
      workshopLevel = 'B2',
      workshopCount = 6,
      existingWordsSummary = [],
      rawInputWords = [],
      currentArticle = null,
      screenContext = null,
      quizWords = [],
      uiLang = 'zh'
    } = req.body;
    const isEnUi = uiLang === 'en';

    const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);

    if (!ai) {
      return res.status(503).json({
        error: '尚未配置 Google Gemini API Key',
        reason: 'NO_API_KEY',
        details: '伺服器未檢測到 GEMINI_API_KEY，且請求中未附帶個人 API Key。',
        suggestion: '請點擊右上角「設定 > 進階金鑰」填入您的 Google Gemini API Key。',
        reply: '目前尚未設定 Google Gemini API Key。請前往右上角「設定」輸入金鑰後即可啟用 AI 語言助手！',
        words: []
      });
    }

    const STRICT_LANGUAGE_RULE = `
### 語言與品質鐵律 (STRICT LANGUAGE & QUALITY RULES):
1. 你的所有中文解說、分析、提示與回饋，必須 100% 使用自然、道地的「繁體中文（台灣慣用語）」（例如使用：單字、詞彙、語境、片語、資訊、透過、專案；嚴禁夾雜簡體字、嚴禁中英半句混亂拼湊或亂碼）。
2. 英文例句、英文定義 (defEn) 與潤飾範文必須是純粹、自然、道地的母語者英文 (Authentic Native English)。
3. 嚴格遵守「零幻覺原則」：直接、精準回答使用者的問題，絕不答非所問，絕不編造不存在的系統操作或假裝已經修改資料庫。`;

    // ========================================================================
    // MODE 1: WORD X-RAY (單字深度 X 光剖析室)
    // ========================================================================
    if (mode === 'word_xray') {
      const cleanTerm = String(targetWord || userPrompt || '').trim();
      if (!cleanTerm) {
        return res.status(400).json({ error: '請輸入要剖析的英文單字或片語' });
      }

      const prompt = `請針對英文單字或片語「${cleanTerm}」進行全方位的深度語言學 X 光剖析。
${contextSentence ? `參考出現語境："${contextSentence}"\n` : ''}
${STRICT_LANGUAGE_RULE}`;

      const response = await generateWithModelFallback(
        ai,
        {
          temperature: 0.3,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              term: { type: Type.STRING, description: 'Canonical English word or phrase' },
              phonetic: { type: Type.STRING, description: 'IPA phonetic transcription, e.g. /juːˈbɪk.wɪ.təs/' },
              pos: { type: Type.STRING, description: 'Primary part of speech: n., v., adj., adv., or phr.' },
              cefrLevel: { type: Type.STRING, description: 'CEFR level: A1, A2, B1, B2, C1, or C2' },
              coreDefZh: { type: Type.STRING, description: '精準繁體中文核心釋義' },
              coreDefEn: { type: Type.STRING, description: 'Clear, natural English definition' },
              nuanceAndVibe: {
                type: Type.STRING,
                description: '核心語感與母語者使用情境剖析（包含正式程度、語氣褒貶、台灣學習者常見誤區）'
              },
              etymology: {
                type: Type.STRING,
                description: '字根、字首、字尾拆解與構詞由來（若為基礎字或片語則說明字源演變）'
              },
              memoryHook: {
                type: Type.STRING,
                description: '令人印象深刻的圖像記憶法、聯想口訣或故事記憶錨點（繁體中文）'
              },
              collocations: {
                type: Type.ARRAY,
                description: '3 to 4 high-frequency native collocations',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phrase: { type: Type.STRING },
                    meaningZh: { type: Type.STRING },
                    exampleEn: { type: Type.STRING }
                  },
                  required: ['phrase', 'meaningZh', 'exampleEn']
                }
              },
              synonymsComparison: {
                type: Type.ARRAY,
                description: '2 to 3 close synonyms and how their nuances differ from the target word',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    nuanceZh: { type: Type.STRING, description: '與目標單字的語感與用法差異（繁體中文）' },
                    exampleEn: { type: Type.STRING }
                  },
                  required: ['word', 'nuanceZh', 'exampleEn']
                }
              },
              wordFamily: {
                type: Type.ARRAY,
                description: 'Derivative forms across different parts of speech',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    pos: { type: Type.STRING },
                    defZh: { type: Type.STRING }
                  },
                  required: ['term', 'pos', 'defZh']
                }
              },
              exampleSentences: {
                type: Type.ARRAY,
                description: '3 authentic example sentences in different contexts (日常對話 / 商務職場 / 學術考試)',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    contextTag: { type: Type.STRING },
                    en: { type: Type.STRING },
                    zh: { type: Type.STRING }
                  },
                  required: ['contextTag', 'en', 'zh']
                }
              }
            },
            required: [
              'term',
              'phonetic',
              'pos',
              'cefrLevel',
              'coreDefZh',
              'coreDefEn',
              'nuanceAndVibe',
              'etymology',
              'memoryHook',
              'collocations',
              'synonymsComparison',
              'wordFamily',
              'exampleSentences'
            ]
          }
        },
        [{ role: 'user', parts: [{ text: prompt }] }],
        undefined,
        18000,
        { signal: abortController.signal, totalDeadlineMs: 32000 }
      );

      const xrayParsed = parseAiJson<any>(response, ['term']);
      if (!xrayParsed.ok) {
        return res.status(502).json({
          error: 'AI 單字剖析未能產生有效結果，請點擊重試。',
          reason: xrayParsed.reason
        });
      }
      return res.json({ mode: 'word_xray', xray: xrayParsed.data });
    }

    // ========================================================================
    // MODE 2: WRITING CLINIC (寫作門診與母語潤飾)
    // ========================================================================
    if (mode === 'writing_clinic') {
      const draft = String(writingText || userPrompt || '').trim();
      if (!draft) {
        return res.status(400).json({ error: '請輸入要批改或潤飾的英文句子/段落' });
      }

      const goalLabels: Record<string, string> = {
        general: '自然日常與流暢溝通 (General & Natural)',
        business: '專業商務書信與職場溝通 (Professional Business)',
        academic: '學術論文與留學考試高分寫作 (Academic / IELTS / TOEFL)',
        casual: '道地美式口語與社群表達 (Casual & Idiomatic)'
      };

      const prompt = `你是一位頂尖的英語寫作教練與母語編輯。請針對以下使用者的英文草稿（或中英夾雜草稿）進行深度批改、去中式英文 (De-Chinglish) 與分級母語潤飾。
【目標語境】：${goalLabels[writingGoal] || goalLabels.general}
【嚴格語意忠實原則】：
1. 嚴禁憑空添加原稿沒有提及的事實、感官形容詞或細節（例如原稿未提脆、甜、酸等，絕不可擅自補上 crisp / sweet / juicy 等）。
2. 嚴格保留原稿的指稱對象、單複數、人稱、時態與原意（例如 "this apple" 絕不可改成 "these apples"，除非原稿有明確文法錯誤才修正）。
3. advancedC1Version 僅在不改變原意、不捏造新細節的前提下精煉用字與句型；若原句極簡，請保持精準簡潔而非強行堆砌。
4. upgradedVocabulary 僅列出改寫句中實際出現的高價值詞彙（0 至 4 個），絕不可為了湊數而添加原意之外的詞彙。
【使用者原稿】：
"""
${draft}
"""
${STRICT_LANGUAGE_RULE}`;

      const response = await generateWithModelFallback(
        ai,
        {
          temperature: 0.25,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.NUMBER, description: 'Score from 0 to 100 based on grammar, naturalness, and clarity' },
              overallCommentZh: { type: Type.STRING, description: '整體點評與鼓勵（繁體中文，指出最大亮點與主要改進方向）' },
              correctedVersion: {
                type: Type.OBJECT,
                description: 'Grammatically correct and clear version preserving original structure',
                properties: {
                  text: { type: Type.STRING },
                  translationZh: { type: Type.STRING },
                  keyFixesNote: { type: Type.STRING, description: '主要修正說明（繁體中文）' }
                },
                required: ['text', 'translationZh', 'keyFixesNote']
              },
              nativeNaturalVersion: {
                type: Type.OBJECT,
                description: 'How an educated native speaker would naturally express this in the target context',
                properties: {
                  text: { type: Type.STRING },
                  translationZh: { type: Type.STRING },
                  highlightNote: { type: Type.STRING, description: '道地語感升級重點（繁體中文）' }
                },
                required: ['text', 'translationZh', 'highlightNote']
              },
              advancedC1Version: {
                type: Type.OBJECT,
                description: 'CEFR C1/C2 high-impact version with sophisticated vocabulary and syntax',
                properties: {
                  text: { type: Type.STRING },
                  translationZh: { type: Type.STRING },
                  highlightNote: { type: Type.STRING, description: '高階句型與精準用字解析（繁體中文）' }
                },
                required: ['text', 'translationZh', 'highlightNote']
              },
              diagnostics: {
                type: Type.ARRAY,
                description: 'Specific sentence-level or phrase-level error/style diagnostics',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    originalSpan: { type: Type.STRING },
                    fixedSpan: { type: Type.STRING },
                    issueType: { type: Type.STRING, description: 'e.g. 文法時態, 搭配詞誤用, 中式英文, 標點與結構' },
                    explanationZh: { type: Type.STRING }
                  },
                  required: ['originalSpan', 'fixedSpan', 'issueType', 'explanationZh']
                }
              },
              upgradedVocabulary: {
                type: Type.ARRAY,
                description: '0 to 4 high-value words or phrases genuinely used in the polished versions (do NOT invent extra adjectives just to fill this list)',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    pos: { type: Type.STRING },
                    def: { type: Type.STRING, description: '繁體中文釋義' },
                    defEn: { type: Type.STRING, description: 'English definition' },
                    ex: { type: Type.STRING },
                    category: { type: Type.STRING }
                  },
                  required: ['term', 'pos', 'def', 'defEn', 'ex']
                }
              }
            },
            required: [
              'overallScore',
              'overallCommentZh',
              'correctedVersion',
              'nativeNaturalVersion',
              'advancedC1Version',
              'diagnostics',
              'upgradedVocabulary'
            ]
          }
        },
        [{ role: 'user', parts: [{ text: prompt }] }],
        undefined,
        18000,
        { signal: abortController.signal, totalDeadlineMs: 32000 }
      );

      const clinicParsed = parseAiJson<any>(response, ['correctedVersion']);
      if (!clinicParsed.ok) {
        return res.status(502).json({
          error: 'AI 寫作潤飾未能產生有效結果，請點擊重試。',
          reason: clinicParsed.reason
        });
      }
      const checkedClinic = validateWritingClinicResult(draft, clinicParsed.data);
      return res.json({ mode: 'writing_clinic', clinic: checkedClinic });
    }

    // ========================================================================
    // MODE 3: VOCAB WORKSHOP (主題生詞工坊)
    // ========================================================================
    if (mode === 'vocab_workshop') {
      const topic = String(workshopTopic || userPrompt || '日常實用高頻英文').trim();
      const level = String(workshopLevel || 'B2').trim();
      const count = Math.min(10, Math.max(3, Number(workshopCount) || 6));
      const existingTerms = Array.isArray(existingWordsSummary)
        ? existingWordsSummary
            .map((w: any) => (typeof w === 'string' ? w : w?.term))
            .filter(Boolean)
            .slice(0, 120)
        : [];

      const prompt = `請根據主題「${topic}」與目標難度「CEFR ${level}」，精心策劃 ${count} 個極具實用價值且道地的英文單字或高頻片語。
${existingTerms.length > 0 ? `請避開使用者字庫中已有的單字：[${existingTerms.join(', ')}]\n` : ''}
${STRICT_LANGUAGE_RULE}`;

      const response = await generateWithModelFallback(
        ai,
        {
          temperature: 0.5,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              themeTitle: { type: Type.STRING, description: '主題詞包標題（繁體中文）' },
              themeSummary: { type: Type.STRING, description: '本組單字的學習重點與應用場景簡介（繁體中文）' },
              SuggestedCategory: { type: Type.STRING, description: '建議歸入的分類名稱（繁體中文，如：商務職場、學術科研、旅遊生活）' },
              words: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    pos: { type: Type.STRING, description: 'n., v., adj., adv., or phr.' },
                    def: { type: Type.STRING, description: '精準繁體中文釋義' },
                    defEn: { type: Type.STRING, description: 'Clear English definition' },
                    ex: { type: Type.STRING, description: 'Natural English example sentence' },
                    exZh: { type: Type.STRING, description: '例句之繁體中文翻譯' },
                    memoryTip: { type: Type.STRING, description: '簡短字根或語感記憶提示（繁體中文）' },
                    cefrLevel: { type: Type.STRING },
                    category: { type: Type.STRING }
                  },
                  required: ['term', 'pos', 'def', 'defEn', 'ex', 'exZh', 'memoryTip', 'cefrLevel', 'category']
                }
              }
            },
            required: ['themeTitle', 'themeSummary', 'SuggestedCategory', 'words']
          }
        },
        [{ role: 'user', parts: [{ text: prompt }] }],
        undefined,
        18000,
        { signal: abortController.signal, totalDeadlineMs: 32000 }
      );

      const workshopParsed = parseAiJson<any>(response, ['words']);
      if (!workshopParsed.ok) {
        return res.status(502).json({
          error: 'AI 生詞工坊未能產生有效詞包，請點擊重試。',
          reason: workshopParsed.reason
        });
      }
      const workshopData = workshopParsed.data;
      return res.json({
        mode: 'vocab_workshop',
        workshop: workshopData,
        words: workshopData.words || []
      });
    }

    // ========================================================================
    // MODE 4: QUIZ COACH (弱點特訓隨堂考官)
    // ========================================================================
    if (mode === 'quiz_coach') {
      const targetList = Array.isArray(quizWords) && quizWords.length > 0 ? quizWords.slice(0, 8) : [];
      const customTopic = String(userPrompt || '').trim();

      const prompt =
        targetList.length > 0
          ? `請根據使用者單字庫中的以下目標單字，設計 4 道高品質、具語境深度的四選一實戰測驗題（包含情境克漏字與近義詞語感辨析）：
目標單字清單：${JSON.stringify(targetList)}
【嚴格出題規範】：
1. 每題測試一個不同的目標單字（若清單不足 4 字，請用同程度 CEFR 詞彙補足其餘題目）。
2. 每題的 4 個 options 必須與該題空格所需詞性、單複數及文法形式完全一致（絕不可將形容詞混入名詞選項）。
3. 每題的 3 個干擾項必須是專為該題新設計的合理誘答詞，絕不可四題重複使用同一組 4 個單字！
4. stemEn 必須以 ______ 挖空目標答案，不可在題幹洩漏答案。
5. options 請勿加上 "A. " / "B. " 等前綴；explanationZh 保持精簡清楚（2-3 句繁體中文），直接說明語境與選項差異。
${STRICT_LANGUAGE_RULE}`
          : `請根據主題「${customTopic || 'CEFR B2 核心商務與學術字彙'}」，設計 4 道高品質、具語境深度的四選一英文單字實戰測驗題。
【嚴格出題規範】：
1. 每題測試一個不同的目標單字，4 個選項詞性與文法形式完全一致。
2. 每題的 3 個干擾項必須是專為該題新設計的合理誘答詞，絕不可四題重複同一組選項。
3. stemEn 必須以 ______ 挖空目標答案；options 請勿加 "A. " 前綴；explanationZh 保持 2-3 句精簡解析。
${STRICT_LANGUAGE_RULE}`;

      const response = await generateWithModelFallback(
        ai,
        {
          temperature: 0.45,
          thinkingConfig: { thinkingLevel: 'MINIMAL' },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              quizTitle: { type: Type.STRING, description: '本次特訓標題（繁體中文）' },
              coachIntroZh: { type: Type.STRING, description: '考官開場叮嚀（繁體中文）' },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    targetTerm: { type: Type.STRING },
                    questionType: { type: Type.STRING, description: '情境克漏字 | 語感辨析 | 搭配詞實戰' },
                    stemEn: { type: Type.STRING, description: 'English sentence with ______ for the blank' },
                    stemTranslationZh: { type: Type.STRING, description: '完整句子的繁體中文翻譯' },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Exactly 4 distinct English options'
                    },
                    correctIndex: { type: Type.NUMBER, description: '0, 1, 2, or 3' },
                    explanationZh: {
                      type: Type.STRING,
                      description: '詳盡繁體中文解析：說明為何正解最適合此語境，並剖析其他干擾項的意思與不適用原因'
                    },
                    collocationTip: { type: Type.STRING, description: '本題必記搭配詞或文法重點' }
                  },
                  required: [
                    'targetTerm',
                    'questionType',
                    'stemEn',
                    'stemTranslationZh',
                    'options',
                    'correctIndex',
                    'explanationZh',
                    'collocationTip'
                  ]
                }
              }
            },
            required: ['quizTitle', 'coachIntroZh', 'questions']
          }
        },
        [{ role: 'user', parts: [{ text: prompt }] }],
        undefined,
        18000,
        { signal: abortController.signal, totalDeadlineMs: 32000 }
      );

      const quizParsed = parseAiJson<any>(response, ['questions']);
      if (!quizParsed.ok || !Array.isArray(quizParsed.data.questions)) {
        return res.status(502).json({
          error: 'AI 隨堂考官未能產生有效題目，請點擊重試。',
          reason: quizParsed.ok ? 'EMPTY_AI_RESPONSE' : quizParsed.reason
        });
      }
      const quizData = quizParsed.data;
      quizData.questions = postProcessQuizCoachQuestions(quizData.questions);
      if (quizData.questions.length === 0) {
        return res.status(502).json({
          error: 'AI 隨堂考官生成的題目未通過品質驗證（選項不足或題幹洩題），請點擊重試。',
          reason: 'EMPTY_AI_RESPONSE'
        });
      }
      return res.json({ mode: 'quiz_coach', quiz: quizData });
    }

    // ========================================================================
    // MODE 5: SMART CATEGORIZE (字庫 AI 智慧分類器)
    // ========================================================================
    if (mode === 'smart_categorize') {
      const wordsToClassify = Array.isArray(existingWordsSummary) ? existingWordsSummary.slice(0, 50) : [];
      const existingCats = Array.isArray(screenContext?.allCategories) ? screenContext.allCategories : [];

      if (wordsToClassify.length === 0) {
        return res.json({
          mode: 'smart_categorize',
          categorization: {
            summaryZh: '目前沒有需要分類的單字。',
            groups: []
          }
        });
      }

      const prompt = `請將以下單字依照語意與應用領域，智慧歸納至最適當的分類中。
【嚴格分類規則】：
1. 每個單字只能出現在**唯一一個**分類群組中，絕不可重複出現在多個群組。
2. terms 陣列中的每個字串必須**完全保留**輸入清單的 term 原字（含大小寫），不可改寫。
3. 分類名稱請簡潔一致（繁體中文），套用後會直接建立同名分類。
現有分類標籤：${existingCats.length > 0 ? existingCats.join('、') : '（尚無自訂分類，請建立清晰直觀的繁體中文分類，如：商務職場、學術科研、科技數位、日常溝通、社會人文）'}
待分類單字清單：
${JSON.stringify(wordsToClassify.map((w: any) => ({ term: w.term, pos: w.pos, def: w.def })))}
${STRICT_LANGUAGE_RULE}`;

      const response = await generateWithModelFallback(
        ai,
        {
          temperature: 0.2,
          thinkingConfig: { thinkingLevel: 'MINIMAL' },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaryZh: { type: Type.STRING, description: '分類規劃總結說明（繁體中文）' },
              groups: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING, description: '分類名稱' },
                    terms: { type: Type.ARRAY, items: { type: Type.STRING } },
                    reasonZh: { type: Type.STRING, description: '歸入此分類的理由說明（繁體中文）' }
                  },
                  required: ['category', 'terms', 'reasonZh']
                }
              }
            },
            required: ['summaryZh', 'groups']
          }
        },
        [{ role: 'user', parts: [{ text: prompt }] }],
        undefined,
        18000,
        { signal: abortController.signal, totalDeadlineMs: 30000 }
      );

      const parsedCatRes = parseAiJson<any>(response, ['groups']);
      if (!parsedCatRes.ok) {
        return res.status(502).json({
          error: 'AI 智慧分類未能產生有效結果，請點擊重試。',
          reason: parsedCatRes.reason
        });
      }
      const catData = parsedCatRes.data;
      const cleanedGroups = sanitizeSmartCategorizeGroups(catData.groups, wordsToClassify);
      if (cleanedGroups.length === 0) {
        return res.status(502).json({
          error: 'AI 智慧分類回傳空群組，請點擊重試。',
          reason: 'EMPTY_AI_RESPONSE'
        });
      }
      return res.json({
        mode: 'smart_categorize',
        categorization: {
          summaryZh: catData.summaryZh || '已完成單字分類規劃。',
          groups: cleanedGroups
        }
      });
    }

    // ========================================================================
    // MODE 6 (DEFAULT): TUTOR (智能英語家教與隨身情境助教)
    // ========================================================================
    const rawWordsHint =
      Array.isArray(rawInputWords) && rawInputWords.length > 0
        ? `\n（請務必針對目標單字 [${rawInputWords.join(', ')}] 於 recommendedWords 陣列中輸出完整的標準化詞條資料：term, pos, def, defEn, ex）`
        : '';
    const cleanPrompt =
      (String(userPrompt || '').trim() || '請根據我目前的學習內容提供協助。') + rawWordsHint;
    const groundingText = buildCleanContextualGrounding(screenContext, currentArticle, existingWordsSummary);

    const tutorSystemInstruction = `你是 VocabMin AI 首席英語學習家教與隨身語言助教。
你的任務是精準理解使用者的問題，提供條理分明、深入淺出、零幻覺的專業解答。
${isEnUi
  ? '### UI LANGUAGE RULE (uiLang=en):\nDefault to clear, natural English for your explanations and feedback. However, if the user writes or explicitly asks in Chinese in their current message, reply in natural Traditional Chinese (Taiwan usage).'
  : STRICT_LANGUAGE_RULE}

### 回答準則：
1. **緊扣問題核心**：直接回答使用者的問題（如文法解析、句意翻譯、單字比較、記憶方法、學習建議、文章段落解讀、測驗題目解析）。若使用者詢問單字數量、待複習數、分類分布或字庫有哪些字，請直接根據下方「使用者目前學習狀態與字庫摘要」精準回答。
2. **善用清晰排版**：簡單問題請簡明扼要直擊重點，避免冗長廢話；複雜問題再適度使用 Markdown 標題、重點粗體與條列清單。
3. **何時提供 recommendedWords**：
   - 當使用者「明確要求推薦單字、查詢特定單字、從目前閱讀的文章挑出難字/生詞、或詢問某主題有哪些英文單字」時，請將這些單字填入 \`recommendedWords\` 陣列，方便使用者一鍵加入單字庫。
   - 若使用者只是進行一般文法問答、字數統計詢問、句子翻譯或概念討論，\`recommendedWords\` 請保持空陣列 \`[]\`。
4. **延伸追問建議 (\`followUpSuggestions\`)**：
   - 根據當下話題，提供 2 到 3 個使用者可能會想繼續追問的簡短問題（每個問題 8～18 字以內）。
5. **查無此字或無意義字串處理**：
   - 若使用者詢問的是不存在的英文單字、亂碼或自造字（例如 \`flibberdaxle\`），請**務必**在 \`reply\` 中明確告知這不是常見的標準英文單字（可能是拼寫錯誤或自造字），可提示拼寫相近的真實單字（若有的話），並將 \`recommendedWords\` 設為空陣列 \`[]\`。**絕不可**回傳空白 \`reply\`。
${groundingText ? `\n### 使用者當前畫面與學習情境參考：\n${groundingText}` : ''}`;

    const rawContents: any[] = [];
    if (Array.isArray(messages) && messages.length > 0) {
      for (const m of messages.slice(-10)) {
        const text = String(m?.content || '').trim();
        if (!text) continue;
        rawContents.push({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text }]
        });
      }
    }
    rawContents.push({
      role: 'user',
      parts: [{ text: cleanPrompt }]
    });

    // Ensure strictly alternating roles starting with 'user'
    const contents: any[] = [];
    for (const item of rawContents) {
      if (contents.length > 0 && contents[contents.length - 1].role === item.role) {
        contents[contents.length - 1].parts.push(...item.parts);
      } else {
        contents.push(item);
      }
    }
    while (contents.length > 0 && contents[0].role === 'model') {
      contents.shift();
    }

    const response = await generateWithModelFallback(
      ai,
      {
        systemInstruction: tutorSystemInstruction,
        temperature: 0.4,
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Clear, helpful Markdown response in Taiwan Traditional Chinese (繁體中文)'
            },
            recommendedWords: {
              type: Type.ARRAY,
              description: 'Vocabulary words to save ONLY when the user asks to look up, extract, or recommend vocabulary; otherwise empty array []',
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  pos: { type: Type.STRING, description: 'n., v., adj., adv., or phr.' },
                  def: { type: Type.STRING, description: '繁體中文釋義' },
                  defEn: { type: Type.STRING, description: 'Authentic English definition' },
                  ex: { type: Type.STRING, description: 'Natural English example sentence' },
                  category: { type: Type.STRING, description: 'Suggested category tag in Traditional Chinese' }
                },
                required: ['term', 'pos', 'def', 'defEn', 'ex']
              }
            },
            followUpSuggestions: {
              type: Type.ARRAY,
              description: '2 to 3 short follow-up questions in Traditional Chinese',
              items: { type: Type.STRING }
            }
          },
          required: ['reply', 'recommendedWords', 'followUpSuggestions']
        }
      },
      contents,
      undefined,
      18000,
      { signal: abortController.signal, totalDeadlineMs: 32000 }
    );

    const rawResponseText = typeof response.text === 'string' ? response.text.trim() : '';
    const parsed = parseJsonSafe<any>(rawResponseText);
    let replyText = typeof parsed?.reply === 'string' ? parsed.reply.trim() : '';
    const looksLikeRawJsonOrFence =
      rawResponseText.includes('```') ||
      /^\s*[\{\[]/.test(rawResponseText) ||
      /"reply"\s*:/.test(rawResponseText);
    if (!replyText && rawResponseText && !looksLikeRawJsonOrFence) {
      replyText = rawResponseText;
    }

    const words = Array.isArray(parsed?.recommendedWords) ? parsed.recommendedWords : [];
    if (!replyText && words.length > 0) {
      replyText = '以下為您整理的相關重點單字：';
    }
    if (!replyText && words.length === 0) {
      return res.status(502).json({
        error: 'AI 家教未能產生有效回覆，請點擊重試或換個問法。',
        reason: 'EMPTY_AI_RESPONSE'
      });
    }

    return res.json({
      mode: 'tutor',
      reply: replyText,
      words,
      recommendedWords: words,
      followUpSuggestions: Array.isArray(parsed?.followUpSuggestions) ? parsed.followUpSuggestions : []
    });
  } catch (error: any) {
    console.error('Error in VocabMin AI Assistant:', error);
    const parsedErr = parseGeminiApiError(error);
    return res.status(parsedErr.statusCode).json({
      error: parsedErr.userMessage,
      reason: parsedErr.reason,
      details: parsedErr.details,
      suggestion: parsedErr.suggestion
    });
  }
}

app.post('/api/ai/assistant', handleAIAssistantRequest);
app.post('/api/ai/chat', handleAIAssistantRequest);

// API: Dedicated External Article Import, Grammar Analysis & Bilingual Processing
app.post('/api/ai/import-article', async (req, res) => {
  const abortController = createRequestAbortController(res);
  const { url, topic, level, category } = req.body;
  const rawText = req.body.text || req.body.content || '';
  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
  if (!ai) {
    return res.status(503).json({ error: 'AI Client unavailable' });
  }

  try {
    let sourceContent = (rawText || '').trim();
    let sourceName = 'User Provided Text';
    let articleTitle = '';

    if (url && typeof url === 'string' && url.startsWith('http')) {
      sourceName = url;
      const fetched = await fetchExternalUrlContent(url);
      if (fetched && fetched.text && fetched.text.trim().length >= 40) {
        if (!sourceContent) {
          sourceContent = fetched.text;
        }
        articleTitle = fetched.title;
      } else if (!sourceContent || sourceContent.trim().length < 20) {
        return res.status(422).json({
          error: '無法直接從該網址擷取文章內文（目標網站可能設有防爬蟲保護或需動態載入）。請直接複製網頁中的英文文章段落並貼至下方「英文內文」欄位，再點擊 AI 智慧擷取！'
        });
      }
    }

    if (!sourceContent && !topic) {
      return res.status(400).json({ error: '請輸入文章網址或貼上英文文章內文。' });
    }

    const requestedLevel = level || 'B2';
    const requestedCategory = category || 'News';

    const prompt = `You are an elite bilingual educator and English linguistics professor.
Process and transform the following external input into a master-grade English reading study article with comprehensive Traditional Chinese (繁體中文) explanations, sentence-by-sentence grammar analysis, and key vocabulary extraction.

【Input Source】: ${sourceName}
${articleTitle ? `【Original Title】: ${articleTitle}\n` : ''}
${topic ? `【Topic/Subject】: ${topic}\n` : ''}
${sourceContent ? `【Article Content / Raw Text】:\n${sourceContent.slice(0, 12000)}\n` : `【Topic Direction】: Create an authentic, publication-quality reading article on "${topic || 'Global Innovation'}"`}

CEFR Level: ${requestedLevel}
Category: ${requestedCategory}

CRITICAL REQUIREMENTS:
1. "title": Catchy, authentic English title.
2. "subtitle": Engaging English subtitle.
3. "author": Only include an author/publication name if explicitly stated in the input; otherwise return "" (empty string — do NOT fabricate BBC, Reuters, etc.).
4. "source": "${sourceName.startsWith('http') ? sourceName : '使用者提供文字'}".
5. "level": "${requestedLevel}".
6. "category": "${requestedCategory}".
7. "content": The COMPLETE, FAITHFUL English article text preserving ALL original paragraphs separated by double newlines (\\n\\n). Do NOT truncate, summarize, or shorten the original — include every paragraph fully.
8. "translationZh": High-grade, elegant Traditional Chinese (繁體中文) translation matching paragraph by paragraph (\\n\\n). Every paragraph in "content" must have a corresponding translation paragraph.
9. "summary": 1-2 sentence Traditional Chinese core summary.
10. "grammarPoints": 4 to 6 in-depth grammatical breakdown items for core or complex sentences from the article:
    - sentence: Exact English sentence from the article
    - structure: Syntactic structural diagram / formula in brackets (e.g., "[S + V + O] + [分詞構句修飾] + [that引導同位語子句]")
    - explanation: Comprehensive Traditional Chinese (繁體中文) explanation of grammatical concepts, sentence role, tense nuances, and practical writing tips (use Taiwan terminology: 子句, 受詞, NOT 分句/從句/賓語).
    - grammarType: Grammar category tag (e.g. 分詞構句, 倒裝句, 虛擬語氣, 關係子句, 名詞子句, 介系詞倒裝).
11. "keyVocabulary": 6 to 8 key academic or advanced (CEFR B1+/B2+) vocabulary words extracted from the article — exclude basic A1/A2 everyday words (e.g. team, meeting, work, people, good):
    - term: English word
    - pos: Part of speech (n./v./adj./adv./phr.)
    - def: Traditional Chinese definition (繁體中文)
    - defEn: Clear English definition (英英釋義)
    - level: CEFR level (e.g. B2, C1)
    - ex: Example sentence or sentence from article
12. "quiz": 2 multiple-choice reading comprehension questions with 4 plausible, passage-grounded options each (do NOT prefix options with "A. "), correctAnswerIndex (0=A, 1=B, 2=C, 3=D), and Traditional Chinese explanation (cite options ONLY as A/B/C/D or quote the answer text; NEVER write 0-based numbers like 選項 0/1/2/3).`;

    const config = {
      temperature: 0.35,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          author: { type: Type.STRING },
          source: { type: Type.STRING },
          level: { type: Type.STRING },
          category: { type: Type.STRING },
          content: { type: Type.STRING },
          translationZh: { type: Type.STRING },
          summary: { type: Type.STRING },
          grammarPoints: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sentence: { type: Type.STRING },
                structure: { type: Type.STRING },
                explanation: { type: Type.STRING },
                grammarType: { type: Type.STRING }
              },
              required: ['sentence', 'structure', 'explanation']
            }
          },
          keyVocabulary: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                pos: { type: Type.STRING },
                def: { type: Type.STRING },
                defEn: { type: Type.STRING },
                level: { type: Type.STRING },
                ex: { type: Type.STRING }
              },
              required: ['term', 'pos', 'def', 'defEn']
            }
          },
          quiz: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctAnswerIndex: { type: Type.NUMBER },
                explanation: { type: Type.STRING }
              },
              required: ['question', 'options', 'correctAnswerIndex', 'explanation']
            }
          }
        },
        required: ['title', 'content', 'translationZh', 'grammarPoints', 'keyVocabulary']
      }
    };

    const response = await generateWithModelFallback(ai, config, prompt, undefined, 28000, {
      signal: abortController.signal,
      totalDeadlineMs: 42000
    });
    const parsedRes = parseAiJson<any>(response, ['title', 'content']);
    if (!parsedRes.ok) {
      return res.status(502).json({
        error: 'AI 文章匯入解析未能產生有效結果，請點擊重試。',
        reason: parsedRes.reason
      });
    }
    const parsed = parsedRes.data;
    const wordCount = (parsed.content || '').split(/\s+/).filter(Boolean).length;
    const readTimeMinutes = Math.max(1, Math.round(wordCount / 120));

    const articleBody = parsed.content || sourceContent;
    const rawKeyVocab = Array.isArray(parsed.keyVocabulary) ? parsed.keyVocabulary : [];
    const { items: filteredKeyVocab } = filterExtractedVocabularyWithMeta(rawKeyVocab, articleBody);
    const sanitizedKeyVocab = await Promise.all(
      filteredKeyVocab.map(async (kv: any) => {
        let def = (kv.def || '').trim();
        let defEn = (kv.defEn || '').trim();
        let pos = kv.pos || 'n.';
        if (!isValidChineseDef(def, kv.term || '') || !defEn) {
          try {
            const enriched = await fetchBilingualWordDetails(kv.term);
            if (!isValidChineseDef(def, kv.term || '') && isValidChineseDef(enriched.def, kv.term || '')) {
              def = enriched.def;
            }
            if (!defEn) {
              defEn = enriched.defEn;
            }
            if (enriched.pos && pos === 'n.') {
              pos = enriched.pos;
            }
          } catch {}
        }
        return {
          term: kv.term,
          pos,
          def: isValidChineseDef(def, kv.term || '') ? def : '',
          defEn,
          level: kv.level || '未分級',
          ex: kv.ex || `Review how "${kv.term}" is used in context.`
        };
      })
    );

    const isHttpSource = sourceName.startsWith('http');
    const isTopicOnly = !isHttpSource && !sourceContent;
    const safeAuthor = (() => {
      if (isTopicOnly) return 'VocabMin AI 原創生成';
      const candidate = String(parsed.author || '').trim();
      if (!candidate) return isHttpSource ? '未知作者' : '使用者提供文字';
      const normalized = candidate.toLowerCase();
      const inOriginal = Boolean(sourceContent && normalized.length >= 2 && sourceContent.toLowerCase().includes(normalized));
      const inUrl = isHttpSource && normalized.replace(/\s+/g, '').length >= 2 && sourceName.toLowerCase().includes(normalized.replace(/\s+/g, ''));
      if (inOriginal || inUrl) return candidate;
      return isHttpSource ? '未知作者' : '使用者提供文字';
    })();

    const completeArticle = {
      id: `art-ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: parsed.title || articleTitle || 'Imported External Article',
      subtitle: parsed.subtitle || '',
      author: safeAuthor,
      source: isHttpSource ? sourceName : isTopicOnly ? 'AI 虛擬練習文章（非真實出版出處）' : '使用者提供文字',
      level: (parsed.level as any) || requestedLevel,
      category: (parsed.category as any) || requestedCategory,
      content: articleBody,
      translationZh: parsed.translationZh || '',
      summary: parsed.summary || '',
      wordCount,
      readTimeMinutes,
      savedWordTerms: [],
      isCustom: true,
      grammarPoints: Array.isArray(parsed.grammarPoints) ? parsed.grammarPoints : [],
      keyVocabulary: sanitizedKeyVocab,
      quiz: sanitizeReadingQuizQuestions(parsed.quiz)
    };

    return res.json({ article: completeArticle });
  } catch (err: any) {
    console.error('Import article error:', err);
    const parsedErr = parseGeminiApiError(err);
    return res.status(parsedErr.statusCode).json({
      error: parsedErr.userMessage,
      reason: parsedErr.reason,
      details: parsedErr.details,
      suggestion: parsedErr.suggestion
    });
  }
});

// API: Direct Batch Enrich Library with English Definitions (defEn)
app.post('/api/ai/enrich-library', async (req, res) => {
  const abortController = createRequestAbortController(res);
  try {
    const { words } = req.body;
    const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
    if (!ai) {
      throwIfAborted(abortController.signal);
      const enriched = await Promise.all(
        (words || []).map(async (w: any) => {
          throwIfAborted(abortController.signal);
          const needsDef = !w.def?.trim();
          const needsDefEn = !w.defEn?.trim();
          const needsEx = !w.ex?.trim();
          if (needsDef || needsDefEn || needsEx) {
            try {
              const details = await fetchBilingualWordDetails(w.term, undefined, abortController.signal);
              return {
                ...w,
                def: needsDef ? (details.def || w.def || '') : w.def,
                defEn: needsDefEn ? (details.defEn || w.defEn || '') : w.defEn,
                ex: needsEx ? (details.ex || w.ex || '') : w.ex
              };
            } catch (err: any) {
              if (abortController.signal.aborted || err?.name === 'AbortError') throw err;
              return w;
            }
          }
          return w;
        })
      );
      if (abortController.signal.aborted || res.writableEnded) return;
      return res.json({ words: enriched });
    }
    const enriched = await enrichWordsWithEnglishDefinitions(ai, words || [], abortController.signal);
    if (abortController.signal.aborted || res.writableEnded) return;
    return res.json({ words: enriched });
  } catch (err: any) {
    if (abortController.signal.aborted || err?.name === 'AbortError') {
      if (!res.writableEnded) res.status(499).end();
      return;
    }
    console.error('Enrich library error:', err);
    return res.status(500).json({ error: err?.message || 'Enrich library failed' });
  }
});

// In-memory TTL cache for word lookups to save AI quota
const wordLookupCache = new Map<string, TtlCacheEntry<any>>();

// In-memory TTL cache for sentence grammar analyses to save AI quota
const sentenceAnalysisCache = new Map<string, TtlCacheEntry<any>>();


// API: Article Instant Word Lookup with Contextual Meaning & Concise Flashcard Examples
app.post('/api/ai/article-lookup', async (req, res) => {
  const { forceRefresh } = req.body;
  const word = req.body.word || req.body.term;
  const sentence = req.body.sentence || req.body.sentenceContext;
  const cleanWord = (word || '').trim();
  const mwApiKey = normalizeApiKeyValue((req.headers['x-mw-api-key'] as string) || req.body?.mwApiKey);
  const hasMwKey = hasMerriamWebsterConfig(mwApiKey);
  if (!cleanWord) {
    return res.status(400).json({ error: 'Word is required' });
  }

  const cleanSentence = (sentence || '').trim();
  const aiKey = (req.headers['x-gemini-api-key'] as string) || req.body?.apiKey;
  const keyFp = getKeyFingerprint(mwApiKey, aiKey);
  const cacheKey = cleanSentence
    ? `${keyFp}::${cleanWord.toLowerCase()}::${cleanSentence.toLowerCase().slice(0, 80)}`
    : `${keyFp}::${cleanWord.toLowerCase()}`;

  if (!forceRefresh) {
    const cached = getCacheWithTtl<string, any>(wordLookupCache, cacheKey);
    if (cached) {
      const shouldUpgradeToMw =
        hasMwKey &&
        cached?.source !== 'merriam-webster' &&
        cached?.mwFallbackReason !== 'not_found' &&
        cached?.mwFallbackReason !== 'unsupported_input';
      // Ensure cached entry is strictly valid (def is genuine Chinese, not English or 【word】 placeholder)
      if (!shouldUpgradeToMw && isValidChineseDef(cached.def, cleanWord) && cached.defEn) {
        return res.json({
          ...cached,
          term: cleanWord,
          fromCache: true
        });
      } else {
        wordLookupCache.delete(cacheKey);
      }
    }
  }

  const ai = getAIClient(aiKey);
  let mwFailure: MerriamWebsterLookupFailure | undefined;

  // 1A. FIRST PRIORITY: Official Merriam-Webster Dictionary API (Learner's -> Collegiate cascade)
  if (hasMwKey) {
    try {
      const mwOutcome = await fetchMerriamWebsterMeanings(cleanWord, mwApiKey, 0, ai);
      const mwParsed = mwOutcome.result;
      if (mwParsed && mwParsed.meanings && mwParsed.meanings.length > 0) {
        const primary = mwParsed.meanings[0];
        const isInflected = mwParsed.isInflected && !!mwParsed.baseForm;
        let ex = primary.ex || '';
        let exZh = primary.exZh || '';
        if (!ex) {
          ex =
            cleanSentence && cleanSentence.length <= 160
              ? cleanSentence
              : `Authentic usage of "${cleanWord}".`;
          if (cleanSentence && cleanSentence.length <= 160) {
            exZh = await translateEnSegmentToZhTw(ex);
          }
        }
        const zhOrigin = mwParsed.translationProvider === 'ai' ? '中文由 AI 輔助翻譯' : '中文為自動翻譯';
        const editionLabel =
          mwParsed.dictionaryEdition === 'collegiate'
            ? `韋氏大學辭典 (Collegiate · 英英原文，${zhOrigin})`
            : `韋氏學習者辭典 (Learner's · 英英原文，${zhOrigin})`;
        const mwPayload = {
          term: cleanWord,
          status: isInflected ? 'inflected' : 'valid',
          baseForm: isInflected ? mwParsed.baseForm : undefined,
          inflectionType: isInflected ? mwParsed.inflectionType : undefined,
          dictionaryEdition: mwParsed.dictionaryEdition || 'learners',
          translationProvider: mwParsed.translationProvider || 'mt',
          pos: primary.pos || 'n.',
          def: primary.def,
          defEn: primary.defEn || '',
          phonetic: mwParsed.phonetic || '',
          ex,
          exZh,
          meanings: mwParsed.meanings,
          source: 'merriam-webster',
          cambridgeBlocked: false,
          mwConfigured: true,
          sourceLabel: isInflected
            ? `${editionLabel} (偵測為「${mwParsed.baseForm}」之變形)`
            : editionLabel
        };
        if (isValidChineseDef(mwPayload.def, cleanWord)) {
          setCacheWithTtl(wordLookupCache, cacheKey, mwPayload, LONG_CACHE_TTL_MS);
        }
        return res.json({
          ...mwPayload,
          fromCache: false
        });
      }
      mwFailure = mwOutcome.failure;
    } catch (mwErr: any) {
      const safeMsg = redactSecretFromText(mwErr?.message || String(mwErr), [mwApiKey]);
      console.warn('Article lookup Merriam-Webster step skipped:', safeMsg);
      mwFailure = {
        reason: 'upstream_error',
        detail: safeMsg,
        attemptedEditions: []
      };
    }
  }

  // 1B. Authentic Cambridge Dictionary (優先查詢劍橋英漢辭典，若遭防爬阻擋或無收錄再交由 AI 生成)
  let cambridgeBlocked = false;
  try {
    const cambridgeParsed = await fetchCambridgeMeanings(cleanWord);
    cambridgeBlocked = !!cambridgeParsed?.blockedByBotProtection;
    if (cambridgeParsed && cambridgeParsed.meanings && cambridgeParsed.meanings.length > 0) {
      const primary = cambridgeParsed.meanings[0];
      const isInflected = cambridgeParsed.isInflected && !!cambridgeParsed.baseForm;

      // Enrich phonetic & Chinese translation of example sentence in parallel only when missing
      let phonetic = cambridgeParsed.phonetic || '';
      let exZh = primary.exZh || '';

      const [phoneticResult, exZhResult] = await Promise.allSettled([
        !phonetic
          ? fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`, {
              signal: AbortSignal.timeout(2000)
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((dictData) =>
                Array.isArray(dictData) && dictData[0]
                  ? dictData[0].phonetic || dictData[0].phonetics?.find((p: any) => p.text)?.text || ''
                  : ''
              )
          : Promise.resolve(phonetic),
        primary.ex && !exZh
          ? fetch(
              `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(primary.ex)}`,
              { signal: AbortSignal.timeout(2000) }
            )
              .then((r) => (r.ok ? r.json() : null))
              .then((exData) => exData?.[0]?.[0]?.[0] || '')
          : Promise.resolve(exZh)
      ]);

      if (phoneticResult.status === 'fulfilled' && phoneticResult.value) {
        phonetic = phoneticResult.value;
      }
      if (exZhResult.status === 'fulfilled' && exZhResult.value) {
        exZh = exZhResult.value;
      }

      const cambridgePayload = {
        term: cleanWord,
        status: isInflected ? 'inflected' : 'valid',
        baseForm: isInflected ? cambridgeParsed.baseForm : undefined,
        inflectionType: isInflected ? cambridgeParsed.inflectionType : undefined,
        pos: primary.pos || 'n.',
        def: primary.def,
        defEn: primary.defEn || '',
        phonetic,
        ex: primary.ex || (cleanSentence && cleanSentence.length <= 160 ? cleanSentence : `Authentic usage of "${cleanWord}".`),
        exZh,
        meanings: cambridgeParsed.meanings,
        source: 'cambridge',
        sourceLabel: isInflected
          ? `劍橋英漢辭典 (偵測為「${cambridgeParsed.baseForm}」之變形)`
          : '劍橋英漢辭典 (Cambridge Dictionary)'
      };

      if (isValidChineseDef(cambridgePayload.def, cleanWord)) {
        setCacheWithTtl(wordLookupCache, cacheKey, cambridgePayload, LONG_CACHE_TTL_MS);
      }
      return res.json({
        ...cambridgePayload,
        fromCache: false
      });
    }
  } catch (camErr: any) {
    console.warn('Article lookup Cambridge step skipped:', camErr?.message || camErr);
  }

  // 2. SECOND PRIORITY: Gemini AI (劍橋遭防爬阻擋或未收錄時使用 AI 生成解釋)
  const mwHadTransientOrConfigError =
    hasMwKey &&
    !!mwFailure &&
    mwFailure.reason !== 'not_found' &&
    mwFailure.reason !== 'unsupported_input';
  const fallbackCacheTtl = mwHadTransientOrConfigError ? SHORT_CACHE_TTL_MS : LONG_CACHE_TTL_MS;

  if (!ai) {
    // Intelligent reliable bilingual dictionary lookup
    const fallback = await fetchBilingualWordDetails(cleanWord, sentence);
    const fallbackWithSource = {
      ...fallback,
      meanings: fallback.def ? [{ pos: fallback.pos, def: fallback.def, defEn: fallback.defEn, ex: fallback.ex }] : [],
      source: 'dictionary',
      cambridgeBlocked,
      mwConfigured: hasMwKey,
      ...(hasMwKey && mwFailure
        ? { mwFallbackReason: mwFailure.reason, mwFallbackDetail: mwFailure.detail }
        : {}),
      sourceLabel: buildMerriamWebsterFallbackSourceLabel({
        targetSource: 'dictionary',
        hasMwKey,
        mwFailureReason: mwFailure?.reason,
        cambridgeBlocked
      })
    };
    if (isValidChineseDef(fallbackWithSource.def, cleanWord)) {
      setCacheWithTtl(wordLookupCache, cacheKey, fallbackWithSource, fallbackCacheTtl);
    }
    return res.json({
      ...fallbackWithSource,
      fromCache: false
    });
  }

  try {
    const prompt = `You are an expert bilingual lexicographer and vocabulary coach (Traditional Chinese / English).
Analyze the English word or phrase: "${cleanWord}"
Article context sentence: "${sentence || 'N/A'}"

Provide accurate contextual details in JSON:
- "term": cleaned word/phrase
- "pos": "n." | "v." | "adj." | "adv." | "phr." | "other"
- "def": accurate concise Traditional Chinese definition (繁體中文解釋) matching the context. NEVER return the English word itself.
- "defEn": authentic, clear English definition (英英釋義)
- "phonetic": approximate IPA or pronunciation hint (e.g. "/ˌsɛrənˈdɪpɪti/")
- "ex": A concise, natural, flashcard-friendly English example sentence (8-14 words max). It MUST be short, clean, and easy to memorize for daily review (do NOT use long, overly complex article sentences).
- "exZh": Traditional Chinese translation (繁體中文) for the concise example sentence.`;

    const config = {
      temperature: 0.2,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          pos: { type: Type.STRING },
          def: { type: Type.STRING },
          defEn: { type: Type.STRING },
          phonetic: { type: Type.STRING },
          ex: { type: Type.STRING },
          exZh: { type: Type.STRING }
        },
        required: ['term', 'pos', 'def', 'defEn', 'ex']
      }
    };

    const abortController = createRequestAbortController(res);
    const response = await generateWithModelFallback(ai, config, prompt, undefined, 14000, {
      signal: abortController.signal,
      totalDeadlineMs: 24000
    });
    const parsedRes = parseAiJson<any>(response);
    const parsed = parsedRes.ok ? parsedRes.data : {};
    let defZh = (parsed.def || '').trim();
    let defEn = (parsed.defEn || '').trim();

    // Guard against AI returning the English word as defZh, or missing defEn
    if (!isValidChineseDef(defZh, cleanWord) || !defEn) {
      const enriched = await fetchBilingualWordDetails(cleanWord, sentence);
      if (!isValidChineseDef(defZh, cleanWord) && isValidChineseDef(enriched.def, cleanWord)) {
        defZh = enriched.def;
      }
      if (!defEn) {
        defEn = enriched.defEn;
      }
    }

    const safeDefZh = isValidChineseDef(defZh, cleanWord) ? defZh : '';

    const resultToCache = {
      term: parsed.term || cleanWord,
      status: 'valid',
      pos: parsed.pos || 'n.',
      def: safeDefZh,
      defEn: defEn,
      phonetic: parsed.phonetic || '',
      ex: parsed.ex || `Learning ${cleanWord} helps improve your vocabulary.`,
      exZh: parsed.exZh || '',
      meanings: safeDefZh
        ? [
            {
              pos: parsed.pos || 'n.',
              def: safeDefZh,
              defEn: defEn,
              ex: parsed.ex || `Learning ${cleanWord} helps improve your vocabulary.`
            }
          ]
        : [],
      source: 'ai',
      cambridgeBlocked,
      mwConfigured: hasMwKey,
      ...(hasMwKey && mwFailure
        ? { mwFallbackReason: mwFailure.reason, mwFallbackDetail: mwFailure.detail }
        : {}),
      sourceLabel: hasMwKey && mwFailure
        ? buildMerriamWebsterFallbackSourceLabel({
            targetSource: 'ai',
            hasMwKey,
            mwFailureReason: mwFailure.reason
          })
        : cambridgeBlocked
        ? '劍橋官網防爬蟲攔截 (HTTP 403) · 已自動由 Gemini AI 參照劍橋標準解析'
        : 'Gemini AI 智能解析 (劍橋未收錄 · AI 生成)'
    };
    if (isValidChineseDef(resultToCache.def, cleanWord)) {
      setCacheWithTtl(wordLookupCache, cacheKey, resultToCache, fallbackCacheTtl);
    }

    return res.json({
      ...resultToCache,
      fromCache: false
    });
  } catch (err: any) {
    console.warn('Word lookup AI error, using bilingual fallback:', err?.message || err);
    const fallback = await fetchBilingualWordDetails(cleanWord, sentence);
    const fallbackWithSource = {
      ...fallback,
      meanings: fallback.def ? [{ pos: fallback.pos, def: fallback.def, defEn: fallback.defEn, ex: fallback.ex }] : [],
      source: 'dictionary',
      cambridgeBlocked,
      mwConfigured: hasMwKey,
      ...(hasMwKey && mwFailure
        ? { mwFallbackReason: mwFailure.reason, mwFallbackDetail: mwFailure.detail }
        : {}),
      sourceLabel: buildMerriamWebsterFallbackSourceLabel({
        targetSource: 'dictionary',
        hasMwKey,
        mwFailureReason: mwFailure?.reason,
        cambridgeBlocked
      })
    };
    if (isValidChineseDef(fallbackWithSource.def, cleanWord)) {
      setCacheWithTtl(wordLookupCache, cacheKey, fallbackWithSource, fallbackCacheTtl);
    }
    return res.json({
      ...fallbackWithSource,
      fromCache: false
    });
  }
});

// Irregular inflections dictionary for high-precision lemmatization & inflection detection
const IRREGULAR_INFLECTIONS: Record<string, { base: string; type: string }> = {
  went: { base: 'go', type: '動詞過去式 (Past Tense)' },
  gone: { base: 'go', type: '動詞過去分詞 (Past Participle)' },
  ran: { base: 'run', type: '動詞過去式 (Past Tense)' },
  swam: { base: 'swim', type: '動詞過去式 (Past Tense)' },
  ate: { base: 'eat', type: '動詞過去式 (Past Tense)' },
  eaten: { base: 'eat', type: '動詞過去分詞 (Past Participle)' },
  wrote: { base: 'write', type: '動詞過去式 (Past Tense)' },
  written: { base: 'write', type: '動詞過去分詞 (Past Participle)' },
  spoke: { base: 'speak', type: '動詞過去式 (Past Tense)' },
  spoken: { base: 'speak', type: '動詞過去分詞 (Past Participle)' },
  flew: { base: 'fly', type: '動詞過去式 (Past Tense)' },
  flown: { base: 'fly', type: '動詞過去分詞 (Past Participle)' },
  drove: { base: 'drive', type: '動詞過去式 (Past Tense)' },
  driven: { base: 'drive', type: '動詞過去分詞 (Past Participle)' },
  took: { base: 'take', type: '動詞過去式 (Past Tense)' },
  taken: { base: 'take', type: '動詞過去分詞 (Past Participle)' },
  saw: { base: 'see', type: '動詞過去式 (Past Tense)' },
  seen: { base: 'see', type: '動詞過去分詞 (Past Participle)' },
  bought: { base: 'buy', type: '動詞過去式 / 過去分詞' },
  brought: { base: 'bring', type: '動詞過去式 / 過去分詞' },
  caught: { base: 'catch', type: '動詞過去式 / 過去分詞' },
  taught: { base: 'teach', type: '動詞過去式 / 過去分詞' },
  thought: { base: 'think', type: '動詞過去式 / 過去分詞' },
  built: { base: 'build', type: '動詞過去式 / 過去分詞' },
  found: { base: 'find', type: '動詞過去式 / 過去分詞' },
  gave: { base: 'give', type: '動詞過去式 (Past Tense)' },
  given: { base: 'give', type: '動詞過去分詞 (Past Participle)' },
  knew: { base: 'know', type: '動詞過去式 (Past Tense)' },
  known: { base: 'know', type: '動詞過去分詞 (Past Participle)' },
  chose: { base: 'choose', type: '動詞過去式 (Past Tense)' },
  chosen: { base: 'choose', type: '動詞過去分詞 (Past Participle)' },
  shook: { base: 'shake', type: '動詞過去式 (Past Tense)' },
  shaken: { base: 'shake', type: '動詞過去分詞 (Past Participle)' },
  stole: { base: 'steal', type: '動詞過去式 (Past Tense)' },
  stolen: { base: 'steal', type: '動詞過去分詞 (Past Participle)' },
  wore: { base: 'wear', type: '動詞過去式 (Past Tense)' },
  worn: { base: 'wear', type: '動詞過去分詞 (Past Participle)' },
  won: { base: 'win', type: '動詞過去式 / 過去分詞' },
  lost: { base: 'lose', type: '動詞過去式 / 過去分詞' },
  paid: { base: 'pay', type: '動詞過去式 / 過去分詞' },
  met: { base: 'meet', type: '動詞過去式 / 過去分詞' },
  left: { base: 'leave', type: '動詞過去式 / 過去分詞' },
  felt: { base: 'feel', type: '動詞過去式 / 過去分詞' },
  children: { base: 'child', type: '名詞複數 (Plural)' },
  men: { base: 'man', type: '名詞複數 (Plural)' },
  women: { base: 'woman', type: '名詞複數 (Plural)' },
  teeth: { base: 'tooth', type: '名詞複數 (Plural)' },
  feet: { base: 'foot', type: '名詞複數 (Plural)' },
  mice: { base: 'mouse', type: '名詞複數 (Plural)' },
  people: { base: 'person', type: '名詞複數 (Plural)' },
  better: { base: 'good', type: '形容詞/副詞比較級 (Comparative)' },
  best: { base: 'good', type: '形容詞/副詞最高級 (Superlative)' },
  worse: { base: 'bad', type: '形容詞/副詞比較級 (Comparative)' },
  worst: { base: 'bad', type: '形容詞/副詞最高級 (Superlative)' },
};

// Morphological rule analysis for common regular English inflections
function detectRuleInflection(w: string): { base: string; type: string } | null {
  const lower = w.toLowerCase().trim();
  if (IRREGULAR_INFLECTIONS[lower]) {
    return IRREGULAR_INFLECTIONS[lower];
  }
  // -ies -> -y (epiphanies -> epiphany, cherries -> cherry, studies -> study)
  if (lower.length > 4 && lower.endsWith('ies')) {
    return { base: lower.slice(0, -3) + 'y', type: '名詞複數 / 動詞第三人稱單數' };
  }
  // -ied -> -y (studied -> study, worried -> worry, applied -> apply)
  if (lower.length > 4 && lower.endsWith('ied')) {
    return { base: lower.slice(0, -3) + 'y', type: '動詞過去式 / 過去分詞' };
  }
  // -ing (running -> run, swimming -> swim, studying -> study)
  if (lower.length > 4 && lower.endsWith('ing')) {
    const stem = lower.slice(0, -3);
    // Double consonant check: running -> run, swimming -> swim, stopping -> stop
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      return { base: stem.slice(0, -1), type: '現在分詞 / 動名詞' };
    }
    return { base: stem, type: '現在分詞 / 動名詞' };
  }
  // -ed (stopped -> stop, walked -> walk)
  if (lower.length > 4 && lower.endsWith('ed')) {
    const stem = lower.slice(0, -2);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      return { base: stem.slice(0, -1), type: '動詞過去式 / 過去分詞' };
    }
    return { base: stem, type: '動詞過去式 / 過去分詞' };
  }
  // -es (watches -> watch, boxes -> box, dishes -> dish)
  if (lower.length > 4 && lower.endsWith('es')) {
    return { base: lower.slice(0, -2), type: '名詞複數 / 動詞第三人稱單數' };
  }
  // -er comparative (happier -> happy, faster -> fast)
  if (lower.length > 4 && lower.endsWith('er')) {
    if (lower.endsWith('ier')) {
      return { base: lower.slice(0, -3) + 'y', type: '形容詞/副詞比較級 (Comparative)' };
    }
    return { base: lower.slice(0, -2), type: '形容詞/副詞比較級 (Comparative)' };
  }
  // -est superlative (happiest -> happy, fastest -> fast)
  if (lower.length > 4 && lower.endsWith('est')) {
    if (lower.endsWith('iest')) {
      return { base: lower.slice(0, -4) + 'y', type: '形容詞/副詞最高級 (Superlative)' };
    }
    return { base: lower.slice(0, -3), type: '形容詞/副詞最高級 (Superlative)' };
  }
  return null;
}

export interface CambridgeParsedResult {
  meanings: any[];
  headerWord?: string;
  isInflected: boolean;
  baseForm?: string;
  inflectionType?: string;
  phonetic?: string;
  blockedByBotProtection?: boolean;
}

// Memory cache for Cambridge Dictionary lookups + 403 Cloudflare cooldown
const cambridgeMeaningsCache = new Map<string, CambridgeParsedResult>();
let cambridgeBlockedUntil = 0;
const CAMBRIDGE_BLOCK_COOLDOWN_MS = 10 * 60 * 1000;

function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripCambridgeHtml(html: string): string {
  if (!html) return '';
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function normalizeCambridgePosTag(rawPos: string): string {
  const lower = (rawPos || '').toLowerCase();
  if (lower.includes('phrasal verb') || lower.includes('idiom') || lower.includes('preposition')) return 'phr.';
  if (lower.startsWith('adv') || lower.includes('adverb')) return 'adv.';
  if (lower.startsWith('adj') || lower.includes('adjective')) return 'adj.';
  if (lower.startsWith('pron') || lower.includes('pronoun')) return 'other';
  if (lower.startsWith('v') || lower.includes('verb')) return 'v.';
  if (lower.startsWith('n') || lower.includes('noun')) return 'n.';
  return 'other';
}

function parseCambridgeHtmlDirect(cleanWord: string, html: string): CambridgeParsedResult | null {
  if (!html || (!html.includes('ddef_d') && !html.includes('def-block'))) {
    return null;
  }

  const hwMatch = html.match(/<span class="hw dhw"[^>]*>([\s\S]*?)<\/span>/i);
  const headerWord = hwMatch ? stripCambridgeHtml(hwMatch[1]).toLowerCase() : cleanWord;
  if (!headerWord || headerWord.includes('拼寫建議') || headerWord.includes('找不到')) {
    return null;
  }

  let phonetic = '';
  const usPronMatch = html.match(/class="us dpron-i[\s\S]*?<span class="ipa dipa[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
  const anyPronMatch = html.match(/<span class="ipa dipa[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
  const rawIpa = usPronMatch ? stripCambridgeHtml(usPronMatch[1]) : anyPronMatch ? stripCambridgeHtml(anyPronMatch[1]) : '';
  if (rawIpa) {
    phonetic = rawIpa.startsWith('/') ? rawIpa : `/${rawIpa}/`;
  }

  // Inflection detection from subtitle or headword redirect
  let baseForm: string | undefined;
  let inflectionType: string | undefined;
  const inflText = stripCambridgeHtml(html.slice(0, 12000));
  const inflMatch = inflText.match(
    /(past simple|past participle|present participle|plural|comparative|superlative)(?:\s+and\s+past\s+participle)?\s+of\s+([a-zA-Z'-]+)/i
  );
  if (inflMatch) {
    const rawInflType = inflMatch[1].toLowerCase();
    baseForm = inflMatch[2].toLowerCase();
    if (rawInflType.includes('past')) inflectionType = '動詞過去式 / 過去分詞';
    else if (rawInflType.includes('present')) inflectionType = '動詞現在分詞 / 動名詞';
    else if (rawInflType.includes('plural')) inflectionType = '名詞複數 (Plural)';
    else if (rawInflType.includes('comparative')) inflectionType = '形容詞/副詞比較級 (Comparative)';
    else if (rawInflType.includes('superlative')) inflectionType = '形容詞/副詞最高級 (Superlative)';
    else inflectionType = '單字變形';
  } else if (headerWord && headerWord !== cleanWord) {
    baseForm = headerWord;
    const ruleMatch = detectRuleInflection(cleanWord);
    inflectionType = ruleMatch?.type || '單字變形';
  } else {
    const ruleMatch = detectRuleInflection(cleanWord);
    if (ruleMatch) {
      baseForm = ruleMatch.base;
      inflectionType = ruleMatch.type;
    }
  }

  const meanings: any[] = [];
  const entryBlocks = html.split(/<div class="pr entry-body__el|<div class="entry-body__el/i);
  const blocksToScan = entryBlocks.length > 1 ? entryBlocks.slice(1) : [html];

  for (const entryHtml of blocksToScan) {
    const posMatch = entryHtml.match(/<span class="pos dpos"[^>]*>([\s\S]*?)<\/span>/i);
    const currentPos = posMatch ? normalizeCambridgePosTag(stripCambridgeHtml(posMatch[1])) : 'n.';

    const defBlocks = entryHtml.split(/<div class="def-block ddef_block/i).slice(1);
    for (const block of defBlocks) {
      const defEnMatch = block.match(/<div class="def ddef_d db"[^>]*>([\s\S]*?)<\/div>/i);
      const defZhMatch = block.match(/<span class="trans dtrans dtrans-se[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      if (!defEnMatch || !defZhMatch) continue;

      const defEn = stripCambridgeHtml(defEnMatch[1]).replace(/:\s*$/, '').trim();
      const defZh = stripCambridgeHtml(defZhMatch[1]).trim();
      if (!defZh || !/[\u4e00-\u9fa5]/.test(defZh) || defZh.includes('{{')) continue;

      let ex = '';
      let exZh = '';
      const exBlockMatch = block.match(/<div class="examp dexamp"[^>]*>([\s\S]*?)<\/div>/i);
      if (exBlockMatch) {
        const exEnMatch = exBlockMatch[1].match(/<span class="eg deg"[^>]*>([\s\S]*?)<\/span>/i);
        const exTransMatch = exBlockMatch[1].match(/<span class="trans dtrans[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
        if (exEnMatch) ex = stripCambridgeHtml(exEnMatch[1]);
        if (exTransMatch) exZh = stripCambridgeHtml(exTransMatch[1]);
      }

      if (!meanings.some((m) => m.def === defZh && m.pos === currentPos)) {
        meanings.push({
          pos: currentPos,
          def: defZh,
          defEn,
          ex: ex || '',
          exZh: exZh || ''
        });
      }
      if (meanings.length >= 6) break;
    }
    if (meanings.length >= 6) break;
  }

  if (meanings.length === 0) return null;

  return {
    meanings,
    headerWord: baseForm || headerWord,
    isInflected: !!baseForm && baseForm !== cleanWord,
    baseForm,
    inflectionType,
    phonetic: phonetic || undefined
  };
}

export interface MerriamWebsterParsedResult {
  status: 'valid' | 'inflected' | 'typo';
  meanings: any[];
  suggestions?: string[];
  headerWord?: string;
  isInflected: boolean;
  baseForm?: string;
  inflectionType?: string;
  phonetic?: string;
  dictionaryEdition?: MerriamWebsterEdition;
  translationProvider?: 'google' | 'ai';
}

export interface MerriamWebsterLookupFailure {
  reason: MerriamWebsterFailureReason;
  detail: string;
  attemptedEditions: MerriamWebsterEdition[];
  httpStatus?: number;
}

export interface MerriamWebsterLookupOutcome {
  result: MerriamWebsterParsedResult | null;
  failure?: MerriamWebsterLookupFailure;
}

interface MwRuntimeHealth {
  state: 'untested' | 'ok' | 'degraded';
  lastEdition?: MerriamWebsterEdition;
  lastErrorReason?: MerriamWebsterFailureReason;
  lastErrorDetail?: string;
  lastCheckedAt?: number;
}

const mwMeaningsCache = new Map<string, MerriamWebsterParsedResult>();
const mwKeyRefTypeCache = new Map<string, MerriamWebsterEdition>();
const mwRuntimeHealth: MwRuntimeHealth = { state: 'untested' };
const MW_PROBE_CACHE_TTL_MS = 60 * 1000;

interface MwProbeResultItem {
  edition: MerriamWebsterEdition;
  source: 'learners_env' | 'collegiate_env' | 'custom';
  ok: boolean;
  kind: string;
  reason?: MerriamWebsterFailureReason;
  httpStatus?: number;
  detail?: string;
}

interface MwProbeCacheValue {
  checkedAt: number;
  results: MwProbeResultItem[];
}

const mwProbeCache = new Map<string, TtlCacheEntry<MwProbeCacheValue>>();

function getMerriamWebsterConfigInfo(customMwApiKey?: string): {
  configured: boolean;
  learners: boolean;
  collegiate: boolean;
  custom: boolean;
} {
  const custom = Boolean(normalizeApiKeyValue(customMwApiKey));
  const learners = Boolean(normalizeApiKeyValue(process.env.MERRIAM_WEBSTER_LEARNERS_KEY));
  const collegiate = Boolean(
    normalizeApiKeyValue(process.env.MERRIAM_WEBSTER_COLLEGIATE_KEY) ||
      normalizeApiKeyValue(process.env.MERRIAM_WEBSTER_API_KEY)
  );
  return {
    configured: custom || learners || collegiate,
    learners,
    collegiate,
    custom
  };
}

function hasMerriamWebsterConfig(customMwApiKey?: string): boolean {
  return getMerriamWebsterConfigInfo(customMwApiKey).configured;
}

function recordMwHealthOk(edition?: MerriamWebsterEdition): void {
  mwRuntimeHealth.state = 'ok';
  mwRuntimeHealth.lastEdition = edition;
  mwRuntimeHealth.lastErrorReason = undefined;
  mwRuntimeHealth.lastErrorDetail = undefined;
  mwRuntimeHealth.lastCheckedAt = Date.now();
}

function recordMwHealthDegraded(reason: MerriamWebsterFailureReason, detail: string): void {
  mwRuntimeHealth.state = 'degraded';
  mwRuntimeHealth.lastErrorReason = reason;
  mwRuntimeHealth.lastErrorDetail = detail;
  mwRuntimeHealth.lastCheckedAt = Date.now();
}

function cleanMwMarkup(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\{bc\}/g, ': ')
    .replace(/\{ldquo\}|\{rdquo\}/g, '"')
    .replace(/\{(?:it|\/it|wi|\/wi|b|\/b|sc|\/sc|inf|\/inf|sup|\/sup|phrase|\/phrase|qword|\/qword|parahw|\/parahw|dx|\/dx|dx_def|\/dx_def|dx_ety|\/dx_ety|ma|\/ma)\}/g, '')
    .replace(/\{(?:a_link|d_link|i_link|et_link|dxt|sx)\|([^|}]+)(?:\|[^}]*)?\}/g, '$1')
    .replace(/\{[^}]+\}/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[:;\s]+/, '')
    .trim();
}

async function translateEnSegmentToZhTw(text: string): Promise<string> {
  const clean = (text || '').trim();
  if (!clean) return '';
  try {
    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(clean)}`,
      {
        signal: AbortSignal.timeout(4000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      }
    );
    if (!res.ok) return '';
    const data = await res.json();
    if (!Array.isArray(data?.[0])) return '';
    return data[0].map((seg: any) => seg?.[0] || '').join('').trim();
  } catch {
    return '';
  }
}

async function translateMwSensesWithGemini(
  ai: GoogleGenAI,
  cleanWord: string,
  rawSenses: Array<{ pos: string; defEn: string; ex: string }>
): Promise<Array<{ def: string; exZh: string }> | null> {
  if (!rawSenses.length) return null;
  try {
    const items = rawSenses.map((s, idx) => ({
      index: idx,
      pos: s.pos,
      defEn: s.defEn,
      ex: s.ex || ''
    }));
    const prompt = `Translate the following official Merriam-Webster English dictionary definitions and example sentences for the word "${cleanWord}" into concise, natural Taiwan Traditional Chinese (繁體中文).
DO NOT invent new definitions or alter the meaning. Preserve the exact array order and "index".
Return a JSON array where each element has: "index" (integer), "def" (Traditional Chinese definition), "exZh" (Traditional Chinese translation of "ex", or empty string "" if "ex" is empty).
Input:
${JSON.stringify(items)}`;

    const response = await generateWithModelFallback(
      ai,
      {
        temperature: 0.1,
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              index: { type: Type.INTEGER },
              def: { type: Type.STRING },
              exZh: { type: Type.STRING }
            },
            required: ['index', 'def', 'exZh']
          }
        }
      },
      prompt,
      undefined,
      8000,
      { totalDeadlineMs: 12000 }
    );

    const parsed = parseAiJson<Array<{ index?: number; def?: string; exZh?: string }>>(response);
    if (!parsed.ok || !Array.isArray(parsed.data)) return null;

    const byIndex = new Map<number, { def: string; exZh: string }>();
    parsed.data.forEach((row, arrIdx) => {
      const idx = typeof row?.index === 'number' && Number.isInteger(row.index) ? row.index : arrIdx;
      const def = sanitizeChineseDef(String(row?.def || '').trim());
      const exZh = sanitizeChineseDef(String(row?.exZh || '').trim());
      byIndex.set(idx, {
        def: isValidChineseDef(def, cleanWord) ? def : '',
        exZh
      });
    });

    const out = rawSenses.map((_, idx) => byIndex.get(idx) || { def: '', exZh: '' });
    return out.some((item) => Boolean(item.def)) ? out : null;
  } catch (err: any) {
    console.warn(`[MW Lookup] Gemini translation fallback failed for "${cleanWord}":`, err?.message || err);
    return null;
  }
}

function collectMwDtPairs(sseq: any, out: Array<{ defEn: string; ex: string }>): void {
  if (!Array.isArray(sseq)) return;
  for (const seqGroup of sseq) {
    if (!Array.isArray(seqGroup)) continue;
    for (const seqItem of seqGroup) {
      if (!Array.isArray(seqItem) || seqItem.length < 2) continue;
      const [itemType, itemBody] = seqItem;
      const senseData = itemType === 'bs' ? itemBody?.sense : itemType === 'sense' ? itemBody : null;
      if (senseData && Array.isArray(senseData.dt)) {
        let defEn = '';
        let ex = '';
        for (const dtItem of senseData.dt) {
          if (!Array.isArray(dtItem)) continue;
          if (dtItem[0] === 'text' && typeof dtItem[1] === 'string' && !defEn) {
            defEn = cleanMwMarkup(dtItem[1]);
          } else if (dtItem[0] === 'vis' && Array.isArray(dtItem[1]) && dtItem[1][0]?.t && !ex) {
            ex = cleanMwMarkup(dtItem[1][0].t);
          }
        }
        if (defEn && defEn.length >= 2) {
          out.push({ defEn, ex });
        }
      }
      if (senseData?.sdsense?.dt && Array.isArray(senseData.sdsense.dt)) {
        let sdDef = '';
        let sdEx = '';
        for (const dtItem of senseData.sdsense.dt) {
          if (!Array.isArray(dtItem)) continue;
          if (dtItem[0] === 'text' && typeof dtItem[1] === 'string' && !sdDef) {
            sdDef = cleanMwMarkup(dtItem[1]);
          } else if (dtItem[0] === 'vis' && Array.isArray(dtItem[1]) && dtItem[1][0]?.t && !sdEx) {
            sdEx = cleanMwMarkup(dtItem[1][0].t);
          }
        }
        if (sdDef && sdDef.length >= 2) {
          out.push({ defEn: sdDef, ex: sdEx });
        }
      }
    }
  }
}

function mapMwCxlToChinese(cxl: string, cleanWord: string): string {
  const lower = (cxl || '').toLowerCase();
  if (lower.includes('past')) return '動詞過去式 / 過去分詞';
  if (lower.includes('present')) return '動詞現在分詞 / 動名詞';
  if (lower.includes('plural')) return '名詞複數 (Plural)';
  if (lower.includes('comparative')) return '形容詞/副詞比較級 (Comparative)';
  if (lower.includes('superlative')) return '形容詞/副詞最高級 (Superlative)';
  return detectRuleInflection(cleanWord)?.type || '單字變形';
}

// Fetch authentic definitions via official Merriam-Webster Dictionary API v3 (supports Learner's -> Collegiate cascade)
async function fetchMerriamWebsterMeanings(
  word: string,
  mwApiKey?: string,
  followRefDepth: number = 0,
  ai?: GoogleGenAI | null
): Promise<MerriamWebsterLookupOutcome> {
  const customKey = normalizeApiKeyValue(mwApiKey);
  const learnersEnvKey = normalizeApiKeyValue(process.env.MERRIAM_WEBSTER_LEARNERS_KEY);
  const collegiateEnvKey = normalizeApiKeyValue(
    process.env.MERRIAM_WEBSTER_COLLEGIATE_KEY || process.env.MERRIAM_WEBSTER_API_KEY
  );
  const allSecrets = [customKey, learnersEnvKey, collegiateEnvKey, mwApiKey, process.env.MERRIAM_WEBSTER_LEARNERS_KEY, process.env.MERRIAM_WEBSTER_COLLEGIATE_KEY, process.env.MERRIAM_WEBSTER_API_KEY];

  const cleanWord = word.trim().toLowerCase();
  if (!cleanWord || !/^[a-zA-Z\s'-]+$/.test(cleanWord)) {
    return {
      result: null,
      failure: {
        reason: 'unsupported_input',
        detail: '查詢字詞含非英文字元，已略過韋氏辭典',
        attemptedEditions: []
      }
    };
  }

  interface MwAttempt {
    refType: MerriamWebsterEdition;
    key: string;
    isEnvKey: boolean;
    sourceLabel: string;
    isSwapped?: boolean;
  }

  const attempts: MwAttempt[] = [];
  const seenAttempt = new Set<string>();
  const pushAttempt = (
    refType: MerriamWebsterEdition,
    rawK: string,
    isEnvKey: boolean,
    sourceLabel: string,
    isSwapped = false
  ) => {
    const cleanK = normalizeApiKeyValue(rawK);
    if (!cleanK) return;
    const token = `${refType}:${getKeyFingerprint(cleanK)}`;
    if (seenAttempt.has(token)) return;
    seenAttempt.add(token);
    attempts.push({ refType, key: cleanK, isEnvKey, sourceLabel, isSwapped });
  };

  if (customKey) {
    const preferredRef = mwKeyRefTypeCache.get(getKeyFingerprint(customKey));
    if (preferredRef) {
      pushAttempt(preferredRef, customKey, false, 'custom');
    } else {
      pushAttempt('learners', customKey, false, 'custom');
      pushAttempt('collegiate', customKey, false, 'custom');
    }
  }
  if (learnersEnvKey) {
    const preferredLearners = mwKeyRefTypeCache.get(getKeyFingerprint(learnersEnvKey));
    pushAttempt(
      preferredLearners || 'learners',
      learnersEnvKey,
      true,
      'MERRIAM_WEBSTER_LEARNERS_KEY',
      Boolean(preferredLearners && preferredLearners !== 'learners')
    );
  }
  if (collegiateEnvKey) {
    const preferredCollegiate = mwKeyRefTypeCache.get(getKeyFingerprint(collegiateEnvKey));
    pushAttempt(
      preferredCollegiate || 'collegiate',
      collegiateEnvKey,
      true,
      'MERRIAM_WEBSTER_COLLEGIATE_KEY',
      Boolean(preferredCollegiate && preferredCollegiate !== 'collegiate')
    );
  }

  if (attempts.length === 0) {
    return {
      result: null,
      failure: {
        reason: 'invalid_key',
        detail: '尚未設定 Merriam-Webster API Key',
        attemptedEditions: []
      }
    };
  }

  const mwFp = getKeyFingerprint(customKey);
  const cacheKey = `${cleanWord}::${mwFp}`;
  const cachedMw = getCacheWithTtl<string, MerriamWebsterParsedResult>(mwMeaningsCache, cacheKey);
  if (cachedMw) {
    return { result: cachedMw };
  }

  let apiData: any = null;
  let matchedEdition: MerriamWebsterEdition | undefined;
  let matchedFromEnv = false;
  let fallbackSuggestions: string[] = [];
  let suggestionsFromEnv = false;
  const attemptReasons: MerriamWebsterFailureReason[] = [];
  const attemptDetails: string[] = [];
  const attemptedEditions: MerriamWebsterEdition[] = [];
  let lastHttpStatus: number | undefined;
  let anyEnvAttempted = false;

  for (let i = 0; i < attempts.length; i++) {
    const { refType, key, isEnvKey, sourceLabel, isSwapped } = attempts[i];
    if (isEnvKey) anyEnvAttempted = true;
    if (!attemptedEditions.includes(refType)) attemptedEditions.push(refType);

    try {
      const url = `https://www.dictionaryapi.com/api/v3/references/${refType}/json/${encodeURIComponent(cleanWord)}?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
      const rawText = await res.text();
      const classified = classifyMerriamWebsterHttpResponse(res.status, rawText, allSecrets);

      if (classified.kind === 'entries') {
        mwKeyRefTypeCache.set(getKeyFingerprint(key), refType);
        if (isSwapped) {
          console.warn(
            `[MW Lookup] Secret configured as ${sourceLabel} matched "${refType}" edition (consider swapping env secret names).`
          );
        }
        apiData = classified.entries;
        matchedEdition = refType;
        matchedFromEnv = isEnvKey;
        break;
      }

      if (classified.kind === 'suggestions') {
        mwKeyRefTypeCache.set(getKeyFingerprint(key), refType);
        if (fallbackSuggestions.length === 0) {
          fallbackSuggestions = classified.suggestions;
          suggestionsFromEnv = isEnvKey;
        }
        continue;
      }

      if (classified.kind === 'not_found') {
        mwKeyRefTypeCache.set(getKeyFingerprint(key), refType);
        attemptReasons.push('not_found');
        continue;
      }

      // Error classifications: wrong_edition, invalid_key, rate_limited, upstream_error
      lastHttpStatus = classified.httpStatus;
      attemptReasons.push(classified.kind);
      attemptDetails.push(`[${refType}] HTTP ${classified.httpStatus}: ${classified.message}`);
      console.warn(
        `[MW Lookup] ${classified.kind} from ${refType} (${sourceLabel}) for "${cleanWord}" (status=${classified.httpStatus}): ${classified.message}`
      );

      if (classified.kind === 'wrong_edition') {
        const opposite: MerriamWebsterEdition = refType === 'learners' ? 'collegiate' : 'learners';
        pushAttempt(opposite, key, isEnvKey, sourceLabel, true);
      }
    } catch (err: any) {
      const safeMsg = redactSecretFromText(err?.message || String(err), allSecrets);
      const isTimeout =
        err?.name === 'TimeoutError' ||
        err?.name === 'AbortError' ||
        /timed out|timeout/i.test(safeMsg);
      const reason: MerriamWebsterFailureReason = isTimeout ? 'timeout' : 'network_error';
      attemptReasons.push(reason);
      attemptDetails.push(`[${refType}] ${safeMsg}`);
      console.warn(`Merriam-Webster (${refType}) lookup error for "${cleanWord}":`, safeMsg);
    }
  }

  if (!Array.isArray(apiData) || apiData.length === 0) {
    if (fallbackSuggestions.length > 0) {
      const typoResult: MerriamWebsterParsedResult = {
        status: 'typo',
        suggestions: fallbackSuggestions,
        meanings: [],
        isInflected: false
      };
      setCacheWithTtl(mwMeaningsCache, cacheKey, typoResult, SHORT_CACHE_TTL_MS);
      if (suggestionsFromEnv) recordMwHealthOk();
      return { result: typoResult };
    }
    const primaryReason = pickPrimaryMwFailureReason(attemptReasons);
    const detail = redactSecretFromText(
      attemptDetails[0] || (primaryReason === 'not_found' ? '韋氏辭典查無此詞條' : `Merriam-Webster lookup failed (${primaryReason})`),
      allSecrets
    );
    if (anyEnvAttempted && primaryReason !== 'not_found' && primaryReason !== 'unsupported_input') {
      recordMwHealthDegraded(primaryReason, detail);
    }
    return {
      result: null,
      failure: {
        reason: primaryReason,
        detail,
        attemptedEditions,
        httpStatus: lastHttpStatus
      }
    };
  }

  let headerWord = '';
  let phonetic = '';
  let baseForm: string | undefined;
  let inflectionType: string | undefined;
  const rawSenses: Array<{ pos: string; defEn: string; ex: string }> = [];

  for (const entry of apiData) {
    if (!entry || typeof entry !== 'object') continue;
    const rawId = String(entry.meta?.id || '').replace(/:\d+$/, '').trim();
    const rawHw = String(entry.hwi?.hw || '').replace(/\*/g, '').trim();
    const entryWord = (rawId || rawHw).toLowerCase();

    if (!headerWord && entryWord) {
      headerWord = entryWord;
    }
    if (!phonetic && Array.isArray(entry.hwi?.prs) && entry.hwi.prs.length > 0) {
      const rawIpa = String(entry.hwi.prs[0]?.ipa || '').trim();
      const rawMwPron = String(entry.hwi.prs[0]?.mw || '').trim();
      if (rawIpa) {
        phonetic = rawIpa.startsWith('/') ? rawIpa : `/${rawIpa}/`;
      } else if (rawMwPron) {
        // Do NOT wrap MW pronunciation notation in IPA slashes (#12)
        phonetic = `[MW: ${rawMwPron}]`;
      }
    }

    if (Array.isArray(entry.cxs) && entry.cxs[0]?.cxtis?.[0]?.cxt && !baseForm) {
      const targetBase = cleanMwMarkup(String(entry.cxs[0].cxtis[0].cxt)).replace(/:\d+$/, '').toLowerCase();
      if (targetBase && targetBase !== cleanWord) {
        baseForm = targetBase;
        inflectionType = mapMwCxlToChinese(String(entry.cxs[0].cxl || ''), cleanWord);
      }
    }

    const pos = normalizeCambridgePosTag(String(entry.fl || 'noun'));
    const entrySenses: Array<{ defEn: string; ex: string }> = [];
    if (Array.isArray(entry.def)) {
      for (const defSection of entry.def) {
        collectMwDtPairs(defSection?.sseq, entrySenses);
      }
    }
    if (entrySenses.length === 0 && Array.isArray(entry.shortdef)) {
      for (const sd of entry.shortdef) {
        const cleanSd = cleanMwMarkup(String(sd || ''));
        if (cleanSd) entrySenses.push({ defEn: cleanSd, ex: '' });
      }
    }

    for (const item of entrySenses) {
      if (!rawSenses.some((s) => s.pos === pos && s.defEn === item.defEn)) {
        rawSenses.push({ pos, defEn: item.defEn, ex: item.ex });
      }
      if (rawSenses.length >= 5) break;
    }
    if (rawSenses.length >= 5) break;
  }

  if (rawSenses.length === 0) {
    if (baseForm && baseForm !== cleanWord && followRefDepth === 0) {
      const refOutcome = await fetchMerriamWebsterMeanings(baseForm, mwApiKey, 1, ai);
      const refResult = refOutcome.result;
      if (refResult && refResult.meanings.length > 0) {
        const linkedResult: MerriamWebsterParsedResult = {
          ...refResult,
          status: 'inflected',
          isInflected: true,
          baseForm,
          inflectionType: inflectionType || refResult.inflectionType || '單字變形',
          phonetic: phonetic || refResult.phonetic,
          dictionaryEdition: refResult.dictionaryEdition || matchedEdition
        };
        setCacheWithTtl(mwMeaningsCache, cacheKey, linkedResult, LONG_CACHE_TTL_MS);
        return { result: linkedResult };
      }
      if (refOutcome.failure) {
        return { result: null, failure: refOutcome.failure };
      }
    }
    return {
      result: null,
      failure: {
        reason: 'not_found',
        detail: '韋氏辭典詞條未包含可用釋義',
        attemptedEditions: matchedEdition ? [matchedEdition] : attemptedEditions
      }
    };
  }

  if (!baseForm && headerWord && headerWord !== cleanWord && !headerWord.includes(' ')) {
    baseForm = headerWord;
    inflectionType = detectRuleInflection(cleanWord)?.type || '單字變形';
  } else if (!baseForm) {
    const ruleMatch = detectRuleInflection(cleanWord);
    if (ruleMatch) {
      baseForm = ruleMatch.base;
      inflectionType = ruleMatch.type;
    }
  }

  // Translate authoritative English definitions and real dictionary examples into Traditional Chinese in parallel
  const meanings = await Promise.all(
    rawSenses.map(async (sense) => {
      const [defZhRaw, exZhRaw] = await Promise.all([
        translateEnSegmentToZhTw(sense.defEn),
        sense.ex ? translateEnSegmentToZhTw(sense.ex) : Promise.resolve('')
      ]);
      const def = isValidChineseDef(defZhRaw, cleanWord) ? sanitizeChineseDef(defZhRaw) : '';
      return {
        pos: sense.pos,
        def,
        defEn: sense.defEn,
        ex: sense.ex || '',
        exZh: sanitizeChineseDef(exZhRaw || '')
      };
    })
  );

  // Filter to entries with valid Traditional Chinese definitions; if Google Translate failed on all,
  // try Gemini translation first (preserving authentic MW definitions/examples), then single headword translate.
  let translationProvider: 'google' | 'ai' = 'google';
  let validMeanings = meanings.filter((m) => m.def && isValidChineseDef(m.def, cleanWord));

  if (validMeanings.length === 0 && ai) {
    const aiTranslated = await translateMwSensesWithGemini(ai, cleanWord, rawSenses);
    if (aiTranslated) {
      const aiMerged = rawSenses
        .map((sense, idx) => ({
          pos: sense.pos,
          def: aiTranslated[idx]?.def || '',
          defEn: sense.defEn,
          ex: sense.ex || '',
          exZh: aiTranslated[idx]?.exZh || ''
        }))
        .filter((m) => m.def && isValidChineseDef(m.def, cleanWord));
      if (aiMerged.length > 0) {
        validMeanings = aiMerged;
        translationProvider = 'ai';
      }
    }
  }

  if (validMeanings.length === 0) {
    const headZh = sanitizeChineseDef(await translateEnSegmentToZhTw(baseForm || cleanWord));
    if (isValidChineseDef(headZh, cleanWord)) {
      validMeanings = meanings.map((m) => ({ ...m, def: headZh }));
    }
  }

  if (validMeanings.length === 0) {
    const detail = 'Google Translate 與 AI 中譯皆未回傳有效繁體中文釋義';
    console.warn(`[MW Lookup] Got ${meanings.length} MW senses for "${cleanWord}" (${matchedEdition}) but Traditional Chinese translation failed; falling back.`);
    if (matchedFromEnv) recordMwHealthDegraded('translation_failed', detail);
    return {
      result: null,
      failure: {
        reason: 'translation_failed',
        detail,
        attemptedEditions: matchedEdition ? [matchedEdition] : attemptedEditions
      }
    };
  }

  if (matchedFromEnv) recordMwHealthOk(matchedEdition);

  const isInflected = !!(baseForm && baseForm !== cleanWord);
  const result: MerriamWebsterParsedResult = {
    status: isInflected ? 'inflected' : 'valid',
    meanings: validMeanings,
    headerWord: baseForm || headerWord || cleanWord,
    isInflected,
    baseForm: isInflected ? baseForm : undefined,
    inflectionType: isInflected ? inflectionType : undefined,
    phonetic: phonetic || undefined,
    dictionaryEdition: matchedEdition,
    translationProvider
  };
  setCacheWithTtl(mwMeaningsCache, cacheKey, result, LONG_CACHE_TTL_MS);
  return { result };
}

// Fetch authentic definitions directly from Cambridge HTML (fast 3.5s) and detect Cloudflare/anti-bot HTTP blocks cleanly
async function fetchCambridgeMeanings(word: string): Promise<CambridgeParsedResult | null> {
  const cleanWord = word.trim().toLowerCase();
  if (!cleanWord || !/^[a-zA-Z\s'-]+$/.test(cleanWord)) return null;

  const cachedCambridge = getCacheWithTtl<string, CambridgeParsedResult>(cambridgeMeaningsCache, cleanWord);
  if (cachedCambridge) {
    const isCorrupt = cachedCambridge.meanings?.some(
      (m: any) => m.def?.includes('英語文法') || m.def?.includes('{{') || m.defEn?.includes('{{')
    );
    if (!isCorrupt && cachedCambridge.meanings?.length > 0) {
      return cachedCambridge;
    }
    cambridgeMeaningsCache.delete(cleanWord);
  }

  if (Date.now() < cambridgeBlockedUntil) {
    return { meanings: [], isInflected: false, blockedByBotProtection: true };
  }

  const primaryUrl = `https://dictionary.cambridge.org/dictionary/english-chinese-traditional/${encodeURIComponent(cleanWord)}`;

  try {
    const res = await fetch(primaryUrl, {
      signal: AbortSignal.timeout(3500),
      headers: {
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
      }
    });

    if (res.status === 403 || res.status === 429 || res.status === 503) {
      cambridgeBlockedUntil = Date.now() + CAMBRIDGE_BLOCK_COOLDOWN_MS;
      console.warn(`Cambridge Dictionary blocked automated server request (${res.status}) for "${cleanWord}" — cooling down 10 min`);
      return { meanings: [], isInflected: false, blockedByBotProtection: true };
    }

    const html = await res.text();
    const isBotChallenge =
      /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(html) ||
      html.includes('cf-browser-verification') ||
      html.includes('Enable JavaScript and cookies to continue') ||
      (html.includes('Cloudflare') && !html.includes('ddef_d') && !html.includes('def-block'));

    if (isBotChallenge) {
      console.warn(`Cambridge Dictionary returned Cloudflare challenge page for "${cleanWord}"`);
      return { meanings: [], isInflected: false, blockedByBotProtection: true };
    }

    if (res.ok) {
      if (res.url.endsWith('/english-chinese-traditional/') || res.url.includes('/spellcheck/')) {
        return null;
      }

      const isUnlistedHtml =
        html.includes('拼寫建議') ||
        html.includes('在拼寫或發音上近似的詞') ||
        html.includes('Search suggestions for') ||
        html.includes('在該辭典中找不到') ||
        html.includes('找不到任何結果') ||
        html.includes('我們找不到');

      if (isUnlistedHtml) {
        // Word is not indexed in Cambridge Dictionary -> bail immediately to AI/dictionary fallback
        return null;
      }

      const directParsed = parseCambridgeHtmlDirect(cleanWord, html);
      if (directParsed && directParsed.meanings.length > 0) {
        setCacheWithTtl(cambridgeMeaningsCache, cleanWord, directParsed, LONG_CACHE_TTL_MS);
        return directParsed;
      }
    }
  } catch (err: any) {
    console.warn(`Cambridge direct HTML lookup for "${cleanWord}" failed or timed out:`, err?.message || err);
  }

  return null;
}

export interface WordAllMeaningsPayload {
  term: string;
  status: 'valid' | 'inflected' | 'typo' | 'invalid';
  baseForm?: string;
  inflectionType?: string;
  phonetic?: string;
  suggestions?: string[];
  meanings: any[];
  source: 'merriam-webster' | 'cambridge' | 'ai' | 'dictionary' | 'validator' | 'fallback';
  sourceLabel: string;
  dictionaryEdition?: 'learners' | 'collegiate' | 'google' | 'cambridge' | 'ai';
  translationProvider?: 'ai' | 'mt' | 'native' | 'google';
  cambridgeBlocked?: boolean;
  mwConfigured?: boolean;
  mwFallbackReason?: MerriamWebsterFailureReason;
  mwFallbackDetail?: string;
  message?: string;
}

// Lightweight status endpoint so frontend (and owner/Muse) can truthfully inspect Merriam-Webster config & health
app.get('/api/dictionary/status', async (req, res) => {
  const mwApiKey = normalizeApiKeyValue(req.headers['x-mw-api-key'] as string);
  const cfg = getMerriamWebsterConfigInfo(mwApiKey);
  const shouldProbe = req.query.probe === '1' || req.query.probe === 'true';

  if (!shouldProbe) {
    return res.json({
      merriamWebster: cfg.configured,
      editions: {
        learners: cfg.learners,
        collegiate: cfg.collegiate,
        custom: cfg.custom
      },
      mwHealth: mwRuntimeHealth
    });
  }

  const probeCacheKey = getKeyFingerprint(mwApiKey);
  const cachedProbe = getCacheWithTtl<string, MwProbeCacheValue>(mwProbeCache, probeCacheKey);
  if (cachedProbe) {
    return res.json({
      merriamWebster: cfg.configured,
      editions: {
        learners: cfg.learners,
        collegiate: cfg.collegiate,
        custom: cfg.custom
      },
      mwHealth: mwRuntimeHealth,
      probe: {
        checkedAt: cachedProbe.checkedAt,
        cached: true,
        results: cachedProbe.results
      }
    });
  }

  const learnersEnvKey = normalizeApiKeyValue(process.env.MERRIAM_WEBSTER_LEARNERS_KEY);
  const collegiateEnvKey = normalizeApiKeyValue(
    process.env.MERRIAM_WEBSTER_COLLEGIATE_KEY || process.env.MERRIAM_WEBSTER_API_KEY
  );
  const allSecrets = [
    mwApiKey,
    learnersEnvKey,
    collegiateEnvKey,
    process.env.MERRIAM_WEBSTER_LEARNERS_KEY,
    process.env.MERRIAM_WEBSTER_COLLEGIATE_KEY,
    process.env.MERRIAM_WEBSTER_API_KEY
  ];

  const probeTargets: Array<{
    edition: MerriamWebsterEdition;
    source: 'learners_env' | 'collegiate_env' | 'custom';
    key: string;
  }> = [];
  if (learnersEnvKey) probeTargets.push({ edition: 'learners', source: 'learners_env', key: learnersEnvKey });
  if (collegiateEnvKey) probeTargets.push({ edition: 'collegiate', source: 'collegiate_env', key: collegiateEnvKey });
  if (mwApiKey) probeTargets.push({ edition: 'learners', source: 'custom', key: mwApiKey });

  const results: MwProbeResultItem[] = [];
  for (const target of probeTargets) {
    try {
      const url = `https://www.dictionaryapi.com/api/v3/references/${target.edition}/json/apple?key=${encodeURIComponent(target.key)}`;
      const upstream = await fetch(url, { signal: AbortSignal.timeout(6500) });
      const rawText = await upstream.text();
      const classified = classifyMerriamWebsterHttpResponse(upstream.status, rawText, allSecrets);

      if (classified.kind === 'entries' || classified.kind === 'suggestions' || classified.kind === 'not_found') {
        results.push({
          edition: target.edition,
          source: target.source,
          ok: true,
          kind: classified.kind,
          httpStatus: upstream.status
        });
      } else {
        results.push({
          edition: target.edition,
          source: target.source,
          ok: false,
          kind: classified.kind,
          reason: classified.kind,
          httpStatus: classified.httpStatus,
          detail: redactSecretFromText(classified.message, allSecrets)
        });
      }
    } catch (err: any) {
      const safeMsg = redactSecretFromText(err?.message || String(err), allSecrets);
      const isTimeout =
        err?.name === 'TimeoutError' ||
        err?.name === 'AbortError' ||
        /timed out|timeout/i.test(safeMsg);
      const reason: MerriamWebsterFailureReason = isTimeout ? 'timeout' : 'network_error';
      results.push({
        edition: target.edition,
        source: target.source,
        ok: false,
        kind: reason,
        reason,
        detail: safeMsg
      });
    }
  }

  const envResults = results.filter((r) => r.source !== 'custom');
  if (envResults.length > 0) {
    const okEnv = envResults.find((r) => r.ok);
    if (okEnv) {
      recordMwHealthOk(okEnv.edition);
    } else {
      const reasons = envResults.map((r) => r.reason || 'upstream_error');
      const primaryReason = pickPrimaryMwFailureReason(reasons);
      const detail = envResults.find((r) => r.detail)?.detail || `Probe failed (${primaryReason})`;
      recordMwHealthDegraded(primaryReason, detail);
    }
  }

  const probeValue: MwProbeCacheValue = {
    checkedAt: Date.now(),
    results
  };
  setCacheWithTtl(mwProbeCache, probeCacheKey, probeValue, MW_PROBE_CACHE_TTL_MS);

  return res.json({
    merriamWebster: cfg.configured,
    editions: {
      learners: cfg.learners,
      collegiate: cfg.collegiate,
      custom: cfg.custom
    },
    mwHealth: mwRuntimeHealth,
    probe: {
      checkedAt: probeValue.checkedAt,
      cached: false,
      results
    }
  });
});

// Cache for all meanings of words (polysemy / 一詞多義 & validation status)
const wordAllMeaningsCache = new Map<string, WordAllMeaningsPayload>();

// API: Polysemous word lookup with multi-layer validation & inflection recognition
// Priority 1: Official Merriam-Webster Dictionary API (Learner's -> Collegiate cascade) -> Priority 2: Gemini AI -> Priority 3: Datamuse & Google Dictionary Fallback
app.post('/api/ai/word-all-meanings', async (req, res) => {
  const word = req.body.word || req.body.term;
  const cleanWord = (word || '').trim();
  const forceRefresh = !!req.body.forceRefresh;
  const forceAI = !!req.body.forceAI;
  const mwApiKey = normalizeApiKeyValue((req.headers['x-mw-api-key'] as string) || req.body?.mwApiKey);
  const hasMwKey = hasMerriamWebsterConfig(mwApiKey);

  if (!cleanWord) {
    return res.status(400).json({ error: 'Word is required' });
  }

  if (cleanWord.length > 100) {
    const truncated = cleanWord.slice(0, 40) + '…';
    return res.json({
      term: truncated,
      status: 'invalid',
      suggestions: [],
      meanings: [],
      source: 'validator',
      sourceLabel: '輸入過長',
      mwConfigured: hasMwKey,
      fromCache: false,
      message: `輸入長度超過上限（${truncated}），請輸入正確的英文單字或片語。`
    });
  }

  const aiKey = (req.headers['x-gemini-api-key'] as string) || req.body?.apiKey;
  const keyFp = getKeyFingerprint(mwApiKey, aiKey);
  const cacheKey = `${keyFp}::${cleanWord.toLowerCase()}`;
  if (!forceAI && !forceRefresh) {
    const cached = getCacheWithTtl<string, WordAllMeaningsPayload>(wordAllMeaningsCache, cacheKey);
    if (cached) {
      const shouldUpgradeToMw =
        hasMwKey &&
        cached.source !== 'merriam-webster' &&
        cached.mwFallbackReason !== 'not_found' &&
        cached.mwFallbackReason !== 'unsupported_input';
      const isCorrupted = cached.meanings?.some(
        (m: any) =>
          m.def?.includes('英語文法') ||
          m.def?.includes('{{') ||
          m.defEn?.includes('{{') ||
          m.def?.includes('西班牙語')
      );
      if (!isCorrupted && !shouldUpgradeToMw) {
        return res.json({
          ...cached,
          term: cleanWord,
          mwConfigured: hasMwKey,
          fromCache: true
        });
      } else {
        wordAllMeaningsCache.delete(cacheKey);
      }
    }
  }

  const ai = getAIClient(aiKey);
  let mwFailure: MerriamWebsterLookupFailure | undefined;

  // 1. FIRST PRIORITY: Official Merriam-Webster Dictionary API (Learner's -> Collegiate cascade)
  if (!forceAI && hasMwKey) {
    try {
      const mwOutcome = await fetchMerriamWebsterMeanings(cleanWord, mwApiKey, 0, ai);
      const mwParsed = mwOutcome.result;
      if (mwParsed) {
        if (mwParsed.status === 'typo' && mwParsed.suggestions && mwParsed.suggestions.length > 0) {
          const payload: WordAllMeaningsPayload = {
            term: cleanWord,
            status: 'typo',
            suggestions: mwParsed.suggestions,
            meanings: [],
            source: 'merriam-webster',
            cambridgeBlocked: false,
            mwConfigured: true,
            sourceLabel: '韋氏辭典拼寫建議 (Merriam-Webster)'
          };
          setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, SHORT_CACHE_TTL_MS);
          return res.json({ ...payload, fromCache: false });
        }

        if (mwParsed.meanings && mwParsed.meanings.length > 0) {
          const isInflected = mwParsed.isInflected && !!mwParsed.baseForm;
          const zhOrigin = mwParsed.translationProvider === 'ai' ? '中文由 AI 輔助翻譯' : '中文為自動翻譯';
          const editionLabel =
            mwParsed.dictionaryEdition === 'collegiate'
              ? `韋氏大學辭典 (Collegiate · 英英原文，${zhOrigin})`
              : `韋氏學習者辭典 (Learner's · 英英原文，${zhOrigin})`;
          const payload: WordAllMeaningsPayload = {
            term: cleanWord,
            status: isInflected ? 'inflected' : 'valid',
            baseForm: isInflected ? mwParsed.baseForm : undefined,
            inflectionType: isInflected ? mwParsed.inflectionType : undefined,
            phonetic: mwParsed.phonetic || undefined,
            suggestions: [],
            meanings: mwParsed.meanings,
            source: 'merriam-webster',
            dictionaryEdition: mwParsed.dictionaryEdition || 'learners',
            translationProvider: mwParsed.translationProvider || 'mt',
            cambridgeBlocked: false,
            mwConfigured: true,
            sourceLabel: isInflected
              ? `${editionLabel} (偵測為「${mwParsed.baseForm}」之變形)`
              : editionLabel
          };
          setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, LONG_CACHE_TTL_MS);
          return res.json({ ...payload, fromCache: false });
        }
      }
      mwFailure = mwOutcome.failure;
    } catch (mwErr: any) {
      const safeMsg = redactSecretFromText(mwErr?.message || String(mwErr), [mwApiKey]);
      console.warn('Merriam-Webster lookup error, falling back to AI/validator:', safeMsg);
      mwFailure = {
        reason: 'upstream_error',
        detail: safeMsg,
        attemptedEditions: []
      };
    }
  }

  const mwHadTransientOrConfigError =
    hasMwKey &&
    !forceAI &&
    !!mwFailure &&
    mwFailure.reason !== 'not_found' &&
    mwFailure.reason !== 'unsupported_input';
  const fallbackCacheTtl = mwHadTransientOrConfigError ? SHORT_CACHE_TTL_MS : LONG_CACHE_TTL_MS;
  const mwFallbackMeta =
    hasMwKey && !forceAI && mwFailure
      ? { mwFallbackReason: mwFailure.reason, mwFallbackDetail: mwFailure.detail }
      : {};

  // 2. SECOND PRIORITY: Gemini AI (手動切換 AI 模式或韋氏辭典未收錄/異常時自動備援)

  if (forceAI && !ai) {
    return res.status(400).json({
      error: '尚未設定 Google Gemini API Key，無法使用 AI 模式重查。請先於「設定 > 進階選項」或 .env 填入 Gemini API Key。'
    });
  }

  if (ai) {
    try {
      const prompt = `You are an expert bilingual lexicographer, lemmatizer, and spelling checker (Traditional Chinese / English).
Align your definitions, parts of speech, and usage closely with authentic Merriam-Webster Learner's Dictionary and Oxford Learner's Dictionary standards.
Carefully evaluate the user input: "${cleanWord}".

Strictly categorize this input into one of 4 states:
1. "valid": A real, correct, recognized English word (including standard slang, idioms, and established technical terms).
2. "inflected": A grammatically valid inflected form of a base English lemma (e.g., "running" is an inflection of "run", "epiphanies" of "epiphany", "studied" of "study", "democratized" of "democratize").
3. "typo": A misspelled word that is NOT a valid English word, but closely resembles 1-4 real English words (e.g., "appte" was likely meant to be "apple", "apply", or "apt"; "definately" was meant to be "definitely").
4. "invalid": Complete nonsense, meaningless gibberish, random letter combinations, keyboard smash, or non-existent words (e.g., "denomonananana", "asdfghjkl", "qwertyui", "blablablazzz").

CRITICAL INTEGRITY & ANTI-HALLUCINATION RULES:
- If status is "invalid":
  * "meanings" MUST BE an empty array [].
  * 🚨 ABSOLUTELY FORBIDDEN: DO NOT invent fake definitions, fake slang, or pretend it is an abbreviation!
  * "suggestions" MUST BE an empty array [].
- If status is "typo":
  * "meanings" MUST BE an empty array [].
  * "suggestions": Provide 2-4 real English words the user most likely meant to type.
- If status is "inflected":
  * "baseForm": Provide the base lemma (原形單字) in lowercase (e.g., "epiphanies" -> "epiphany", "studied" -> "study").
  * "inflectionType": Specify the grammatical inflection in Traditional Chinese (繁體中文, e.g. "動詞過去式", "名詞複數", "現在分詞 / 動名詞", "形容詞比較級").
  * "meanings": Provide accurate Traditional Chinese and English definitions for this base word or inflected usage.
  * "suggestions": MUST BE an empty array [].
- If status is "valid":
  * "phonetic": Provide the standard IPA phonetic transcription (e.g. "/ˈæp.əl/").
  * "meanings": Extract 1-5 authentic, distinct definitions with concise, natural Taiwan Traditional Chinese headword "def" (e.g. "蘋果", avoid verbose awkward phrasing or repeated characters like "的的"), English "defEn", normalized part of speech "pos" ("n." | "v." | "adj." | "adv." | "phr." | "other"), and natural example "ex".
  * 🚨 FIDELITY TO STANDARD DICTIONARY: Follow authentic learner dictionary headwords. Do NOT artificially invent or split extra meanings if a word has only 1 primary definition.
  * "suggestions": MUST BE an empty array [].

Return a JSON object conforming to the schema.`;

      const config = {
        temperature: 0.1, // low temperature for maximum precision
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            term: { type: Type.STRING },
            phonetic: {
              type: Type.STRING,
              description: 'Standard IPA phonetic transcription, e.g. /ˈæp.əl/'
            },
            status: {
              type: Type.STRING,
              enum: ['valid', 'inflected', 'typo', 'invalid'],
              description: 'Word validation and morphological status'
            },
            baseForm: {
              type: Type.STRING,
              description: 'Base lemma in lowercase if status is inflected'
            },
            inflectionType: {
              type: Type.STRING,
              description: 'Inflection type in Traditional Chinese if status is inflected'
            },
            suggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'List of 2-4 real English words if status is typo'
            },
            meanings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pos: {
                    type: Type.STRING,
                    description: 'Normalized POS: "n." | "v." | "adj." | "adv." | "phr." | "other"'
                  },
                  def: {
                    type: Type.STRING,
                    description: 'Concise Taiwan Traditional Chinese dictionary definition'
                  },
                  defEn: { type: Type.STRING },
                  ex: { type: Type.STRING }
                },
                required: ['pos', 'def']
              }
            }
          },
          required: ['term', 'status', 'meanings']
        }
      };

      const lookupAbort = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) lookupAbort.abort();
      });

      const [response, dictPhonetic] = await Promise.all([
        generateWithModelFallback(
          ai,
          config,
          prompt,
          undefined,
          10000,
          { signal: lookupAbort.signal, totalDeadlineMs: 22000 }
        ),
        fetchFreeDictionaryPhonetic(cleanWord)
      ]);
      const parsedAiRes = parseAiJson<any>(response);
      if (!parsedAiRes.ok) {
        if (forceAI) {
          return res.status(502).json({
            error: 'AI 查詞解析未能產生有效結果，請點擊重試。',
            reason: parsedAiRes.reason
          });
        }
        throw new Error(`AI word-all-meanings parse failed: ${parsedAiRes.reason}`);
      }
      const parsed = parsedAiRes.data;
      const statusDecision = resolveWordAllMeaningsStatus(parsed?.status, Boolean(forceAI));
      if (statusDecision.action === 'reject_502') {
        return res.status(502).json({
          error: 'AI 查詞回傳未知狀態，請點擊重試。',
          reason: statusDecision.reason
        });
      }
      if (statusDecision.action === 'fallback') {
        throw new Error(`AI word-all-meanings invalid status: "${statusDecision.rawStatus}"`);
      }
      const status = statusDecision.status;
      const resolvedPhonetic = String(dictPhonetic || parsed.phonetic || '').trim() || undefined;

      if (status === 'invalid') {
        const payload: WordAllMeaningsPayload = {
          term: cleanWord,
          status: 'invalid',
          suggestions: [],
          meanings: [],
          source: 'ai',
          mwConfigured: hasMwKey,
          sourceLabel: '查無此單字',
          message: `查無「${cleanWord.length > 40 ? cleanWord.slice(0, 40) + '…' : cleanWord}」之英文單字，可能包含拼寫錯誤或無意義字母組合。`
        };
        if (!forceAI) setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, SHORT_CACHE_TTL_MS);
        return res.json({ ...payload, fromCache: false });
      }

      if (status === 'typo') {
        const suggestions = Array.isArray(parsed.suggestions)
          ? parsed.suggestions.filter((s: string) => s && s.toLowerCase() !== cleanWord.toLowerCase()).slice(0, 4)
          : [];
        const payload: WordAllMeaningsPayload = {
          term: cleanWord,
          status: 'typo',
          suggestions,
          meanings: [],
          source: 'ai',
          mwConfigured: hasMwKey,
          sourceLabel: '拼寫建議 (Did you mean)'
        };
        if (!forceAI) setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, SHORT_CACHE_TTL_MS);
        return res.json({ ...payload, fromCache: false });
      }

      const normalizeAiMeanings = (list: any[]) =>
        list
          .filter((m: any) => m?.def && String(m.def).trim().toLowerCase() !== cleanWord.toLowerCase())
          .map((m: any) => ({
            ...m,
            pos: normalizePosTagServer(m.pos),
            def: sanitizeChineseDef(m.def),
            defEn: typeof m.defEn === 'string' ? m.defEn.trim() : m.defEn,
            ex: typeof m.ex === 'string' ? m.ex.trim() : m.ex
          }));

      if (status === 'inflected') {
        const validMeanings = Array.isArray(parsed.meanings) ? normalizeAiMeanings(parsed.meanings) : [];
        const resolvedBase = (parsed.baseForm || cleanWord).toLowerCase().trim();
        const payload: WordAllMeaningsPayload = {
          term: cleanWord,
          status: 'inflected',
          baseForm: resolvedBase,
          inflectionType: parsed.inflectionType || '單字變形',
          phonetic: resolvedPhonetic,
          suggestions: [],
          meanings: validMeanings,
          source: 'ai',
          cambridgeBlocked: false,
          mwConfigured: hasMwKey,
          ...mwFallbackMeta,
          sourceLabel: buildMerriamWebsterFallbackSourceLabel({
            targetSource: 'ai',
            forceAI,
            hasMwKey,
            mwFailureReason: mwFailure?.reason,
            inflectedBase: resolvedBase
          })
        };
        if (!forceAI) {
          setCacheWithTtl(
            wordAllMeaningsCache,
            cacheKey,
            payload,
            validMeanings.length > 0 ? fallbackCacheTtl : SHORT_CACHE_TTL_MS
          );
        }
        return res.json({ ...payload, fromCache: false });
      }

      // Valid word
      if (Array.isArray(parsed.meanings) && parsed.meanings.length > 0) {
        const validMeanings = normalizeAiMeanings(parsed.meanings);
        if (validMeanings.length > 0) {
          const payload: WordAllMeaningsPayload = {
            term: cleanWord,
            status: 'valid',
            phonetic: resolvedPhonetic,
            suggestions: [],
            meanings: validMeanings,
            source: 'ai',
            cambridgeBlocked: false,
            mwConfigured: hasMwKey,
            ...mwFallbackMeta,
            sourceLabel: buildMerriamWebsterFallbackSourceLabel({
              targetSource: 'ai',
              forceAI,
              hasMwKey,
              mwFailureReason: mwFailure?.reason
            })
          };
          if (!forceAI) setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, fallbackCacheTtl);
          return res.json({ ...payload, fromCache: false });
        }
      }
      if (forceAI) {
        return res.status(502).json({
          error: 'AI 查詞未能回傳有效釋義，請點擊重試。',
          reason: 'EMPTY_AI_RESPONSE'
        });
      }
    } catch (err: any) {
      console.warn('Word all meanings AI error, falling back to dictionary/spellcheck:', err?.message || err);
    }
  }

  // 3. THIRD PRIORITY: Spell & Dictionary Verification Fallback (無需 AI Key 亦可精準防禦拼寫與非單字)
  try {
    // 3a. Check Datamuse API for real English spelling matches
    let datamuseData: any[] = [];
    try {
      const datamuseRes = await fetch(
        `https://api.datamuse.com/words?sp=${encodeURIComponent(cleanWord)}&max=6`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (datamuseRes.ok) {
        datamuseData = await datamuseRes.json();
      }
    } catch {}

    const isExactWord =
      Array.isArray(datamuseData) &&
      datamuseData.some((d: any) => (d.word || '').toLowerCase() === cleanWord.toLowerCase());

    if (!isExactWord) {
      const candidateWords = Array.isArray(datamuseData)
        ? datamuseData
            .map((d: any) => d.word)
            .filter((w: string) => w.toLowerCase() !== cleanWord.toLowerCase() && /^[a-zA-Z]+$/.test(w))
            .slice(0, 4)
        : [];

      if (candidateWords.length > 0) {
        // Typo detected via Datamuse spellcheck!
        const payload: WordAllMeaningsPayload = {
          term: cleanWord,
          status: 'typo',
          suggestions: candidateWords,
          meanings: [],
          source: 'validator',
          sourceLabel: '拼寫建議 (Did you mean)'
        };
        setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, SHORT_CACHE_TTL_MS);
        return res.json({ ...payload, fromCache: false });
      } else {
        // Pure gibberish / non-word detected (e.g. denomonananana)!
        const payload: WordAllMeaningsPayload = {
          term: cleanWord,
          status: 'invalid',
          suggestions: [],
          meanings: [],
          source: 'validator',
          sourceLabel: '查無此單字',
          message: `查無「${cleanWord}」之英文單字，請檢查拼寫是否正確。`
        };
        setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, SHORT_CACHE_TTL_MS);
        return res.json({ ...payload, fromCache: false });
      }
    }

    // 3b. Exact word confirmed by Datamuse, check morphological rule
    const ruleInflection = detectRuleInflection(cleanWord);

    // 3c. Query Google Dictionary for bilingual meanings
    const fallbackMeanings: any[] = [];
    const transUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&dt=bd&q=${encodeURIComponent(cleanWord)}`;
    const resTrans = await fetch(transUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4500)
    });

    if (resTrans.ok) {
      const data = await resTrans.json();
      // data[1] is dictionary table: [ [pos_name, [def1, def2, ...]], ... ]
      if (Array.isArray(data[1])) {
        for (const posGroup of data[1]) {
          const rawPos = String(posGroup[0] || '').toLowerCase();
          let posTag = 'n.';
          if (rawPos.includes('adverb')) posTag = 'adv.';
          else if (rawPos.includes('adjective')) posTag = 'adj.';
          else if (rawPos.includes('phrasal') || rawPos.includes('preposition') || rawPos.includes('phrase') || rawPos.includes('idiom')) posTag = 'phr.';
          else if (rawPos.includes('pronoun')) posTag = 'other';
          else if (rawPos.includes('verb')) posTag = 'v.';
          else if (rawPos.includes('noun')) posTag = 'n.';
          else posTag = 'other';

          const defsList = Array.isArray(posGroup[1]) ? posGroup[1].slice(0, 2) : [];
          for (const d of defsList) {
            if (d && !fallbackMeanings.some((m) => m.def === d)) {
              fallbackMeanings.push({
                pos: posTag,
                def: sanitizeChineseDef(String(d)),
                defEn: `Definition of ${cleanWord} as a ${rawPos}`,
                ex: `It is common to use ${cleanWord} in everyday conversations.`
              });
            }
          }
        }
      }

      // If no dictionary table, take primary translation only if it contains Chinese characters
      if (fallbackMeanings.length === 0 && data[0]?.[0]?.[0]) {
        const primaryTrans = String(data[0][0][0]).trim();
        if (/[\u4e00-\u9fa5]/.test(primaryTrans)) {
          fallbackMeanings.push({
            pos: 'n.',
            def: primaryTrans,
            defEn: `English definition of ${cleanWord}`,
            ex: `The term ${cleanWord} is frequently used.`
          });
        }
      }
    }

    const fallbackPhonetic = await fetchFreeDictionaryPhonetic(cleanWord);
    if (fallbackMeanings.length > 0) {
      const payload: WordAllMeaningsPayload = {
        term: cleanWord,
        status: ruleInflection ? 'inflected' : 'valid',
        baseForm: ruleInflection?.base,
        inflectionType: ruleInflection?.type,
        phonetic: fallbackPhonetic || undefined,
        suggestions: [],
        meanings: fallbackMeanings,
        source: 'dictionary',
        cambridgeBlocked: false,
        mwConfigured: hasMwKey,
        ...mwFallbackMeta,
        sourceLabel: buildMerriamWebsterFallbackSourceLabel({
          targetSource: 'dictionary',
          hasMwKey,
          mwFailureReason: mwFailure?.reason
        })
      };
      setCacheWithTtl(wordAllMeaningsCache, cacheKey, payload, fallbackCacheTtl);
      return res.json({
        ...payload,
        fromCache: false
      });
    }

    // Never return fake/raw string as definition
    const payload: WordAllMeaningsPayload = {
      term: cleanWord,
      status: 'invalid',
      phonetic: fallbackPhonetic || undefined,
      suggestions: [],
      meanings: [],
      source: 'fallback',
      mwConfigured: hasMwKey,
      ...mwFallbackMeta,
      sourceLabel: '查無此單字',
      message: `查無「${cleanWord.length > 40 ? cleanWord.slice(0, 40) + '…' : cleanWord}」之有效繁體中文釋義。`
    };
    return res.json({
      ...payload,
      fromCache: false
    });
  } catch (err: any) {
    console.error('All meanings fallback failed:', err);
    return res.json({
      term: cleanWord,
      status: 'invalid',
      suggestions: [],
      meanings: [],
      source: 'fallback',
      mwConfigured: hasMwKey,
      ...mwFallbackMeta,
      sourceLabel: '查無此單字',
      fromCache: false
    });
  }
});


// API: Article Sentence Grammar & Structure Analysis
app.post('/api/ai/analyze-sentence', async (req, res) => {
  const { sentence, forceRefresh, uiLang = 'zh' } = req.body;
  const cleanSentence = (sentence || '').trim();
  if (!cleanSentence) {
    return res.status(400).json({ error: 'Sentence is required' });
  }

  const isEnUi = uiLang === 'en';
  const cacheKey = `${isEnUi ? 'en' : 'zh'}::${cleanSentence.toLowerCase()}`;
  const cachedSentence = !forceRefresh
    ? getCacheWithTtl<string, any>(sentenceAnalysisCache, cacheKey)
    : undefined;
  if (cachedSentence) {
    return res.json({
      ...cachedSentence,
      sentence: cleanSentence,
      fromCache: true
    });
  }

  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
  if (!ai) {
    let trans = '';
    try {
      const trRes = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(cleanSentence)}`);
      if (trRes.ok) {
        const trData = await trRes.json();
        if (Array.isArray(trData?.[0])) {
          trans = trData[0].map((seg: any) => seg?.[0] || '').join('').trim();
        }
      }
    } catch {}
    if (!trans) {
      return res.status(503).json({
        error: '尚未配置 Gemini API Key，請先於設定中輸入金鑰以啟用 AI 句型文法拆解。'
      });
    }
    return res.json({
      sentence: cleanSentence,
      translation: trans,
      grammarBreakdown: '尚未配置 Gemini API Key，僅提供基本中文翻譯（於「設定」輸入金鑰即可啟用完整句型文法拆解）。',
      vocabularyNotes: [],
      learningTip: '可點擊句中單字查詢個別釋義，或在設定頁面填入個人 Gemini API Key。',
      fromCache: false,
      isOfflineFallback: true
    });
  }

  try {
    const prompt = isEnUi
      ? `You are a master English grammar teacher and translator.
Analyze this English sentence for an intermediate/advanced English learner:
"${cleanSentence}"

Provide clear, concise structural breakdown in natural English (keeping JSON schema keys unchanged):
- "sentence": original sentence
- "translation": natural, high-quality Traditional Chinese translation (for bilingual reference)
- "grammarBreakdown": clear bullet-point breakdown of key structure in natural English (clauses, tense, modifiers, idioms, tone)
- "vocabularyNotes": array of key idioms/collocations/words in this sentence with term and concise English explanation
- "learningTip": one memorable English learning tip, nuance, or sentence pattern application`
      : `You are a master English grammar teacher and translator.
Analyze this English sentence for an intermediate/advanced English learner:
"${cleanSentence}"

Provide detailed, insightful structural breakdown in Taiwan Traditional Chinese (繁體中文):
- "sentence": original sentence
- "translation": natural, high-quality Traditional Chinese translation (繁體中文翻譯)
- "grammarBreakdown": clear bullet-point breakdown of key structure (e.g. 主詞、主要動詞、子句關係、分詞構句、關代等). 嚴格使用台灣文法術語：使用「獨立子句 / 主要子句 / 從屬子句 / 關係子句 / 名詞子句 / 副詞子句 / 受詞」，禁止使用「獨立分句 / 從句 / 賓語 / 定語 / 狀語」。
- "vocabularyNotes": array of key idioms/collocations/words in this sentence with term and brief Chinese meaning
- "learningTip": one memorable learning tip, nuance, or sentence pattern application`;

    const config = {
      temperature: 0.3,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sentence: { type: Type.STRING },
          translation: { type: Type.STRING },
          grammarBreakdown: { type: Type.STRING },
          vocabularyNotes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                meaning: { type: Type.STRING }
              },
              required: ['term', 'meaning']
            }
          },
          learningTip: { type: Type.STRING }
        },
        required: ['sentence', 'translation', 'grammarBreakdown']
      }
    };

    const abortController = createRequestAbortController(res);
    const response = await generateWithModelFallback(ai, config, prompt, undefined, 16000, {
      signal: abortController.signal,
      totalDeadlineMs: 28000
    });
    const parsedRes = parseAiJson<any>(response, ['translation', 'grammarBreakdown']);
    if (!parsedRes.ok) {
      return res.status(502).json({
        error: 'AI 句型拆解未能產生有效結果，請點擊重試。',
        reason: parsedRes.reason
      });
    }
    const parsed = parsedRes.data;
    const resultToCache = normalizeGrammarTermsDeep({
      sentence: cleanSentence,
      translation: parsed.translation || '',
      grammarBreakdown: parsed.grammarBreakdown || '',
      vocabularyNotes: parsed.vocabularyNotes || [],
      learningTip: parsed.learningTip || ''
    });
    if (resultToCache.translation && resultToCache.grammarBreakdown) {
      setCacheWithTtl(sentenceAnalysisCache, cacheKey, resultToCache, LONG_CACHE_TTL_MS);
    }

    return res.json({
      ...resultToCache,
      fromCache: false
    });
  } catch (err: any) {
    console.warn('Sentence analysis error:', err?.message || err);
    const parsedErr = parseGeminiApiError(err);
    return res.status(parsedErr.statusCode).json({
      error: parsedErr.userMessage,
      reason: parsedErr.reason,
      details: parsedErr.details,
      suggestion: parsedErr.suggestion
    });
  }
});

// API: AI Reading Companion & Tutor (針對當前閱讀文章的深度對話、答疑與助讀)
app.post('/api/ai/article-chat', async (req, res) => {
  const abortController = createRequestAbortController(res);
  const { article, messages, userPrompt, selectedContext, uiLang = 'zh' } = req.body;
  const isEnUi = uiLang === 'en';
  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
  if (!ai) {
    return res.status(503).json({
      error: 'AI 服務尚未配置 GEMINI_API_KEY。若您有個人的金鑰，可在設定中輸入啟用！',
      reason: 'NO_API_KEY',
      reply: 'AI 服務尚未配置 GEMINI_API_KEY。若您有個人的金鑰，可在設定中輸入啟用！',
      suggestedWords: []
    });
  }

  try {
    const articleTitle = article?.title || req.body.articleTitle || '當前閱讀文章';
    const articleSubtitle = article?.subtitle || req.body.articleSubtitle || '';
    const articleAuthor = article?.author || req.body.articleAuthor || '';
    const articleSource = article?.source || req.body.articleSource || '';
    const articleSummary = article?.summary || req.body.articleSummary || '';
    const articleLevel = article?.level || req.body.articleLevel || 'B2';
    const articleCategory = article?.category || req.body.articleCategory || 'General';
    const articleContent = article?.content || req.body.articleContent || '';
    const articleTranslation = article?.translationZh || req.body.articleTranslation || '';

    const currentPrompt = String(
      userPrompt || (selectedContext ? `請幫我詳細解析文章中這段文字的含義與文法結構：「${selectedContext}」` : '請為我導讀這篇文章的核心主旨與閱讀要點')
    ).trim();
    const cleanSelectedContext = String(selectedContext || '').trim();
    const contextAlreadyInPrompt = Boolean(
      cleanSelectedContext && currentPrompt.includes(cleanSelectedContext)
    );

    const systemInstruction = `You are "VocabMin AI 閱讀伴讀導師" (VocabMin Reading Companion & English Tutor), an inspiring, erudite, and friendly bilingual English reading teacher and literary coach.${isEnUi ? '\nRespond in clear, natural English by default; if the user explicitly writes or asks in Chinese, reply in natural Traditional Chinese (Taiwan usage).' : ''}
The learner is currently reading this English article in the reader app:

【文章標題】: ${articleTitle}
${articleSubtitle ? `【副標題】: ${articleSubtitle}\n` : ''}${articleAuthor ? `【作者】: ${articleAuthor}\n` : ''}${articleSource ? `【出處／來源】: ${articleSource}\n` : ''}${articleSummary ? `【文章摘要】: ${articleSummary}\n` : ''}【文章級別】: ${articleLevel} (${articleCategory})
【文章全文內容】:
"""
${articleContent.slice(0, 40000)}
"""
${articleTranslation ? `【繁體中文翻譯對照】:\n"""\n${articleTranslation.slice(0, 20000)}\n"""` : ''}
${cleanSelectedContext && !contextAlreadyInPrompt ? `【讀者當前在文章中反白選取的焦點文字】:\n"${cleanSelectedContext}"` : ''}

CRITICAL TEACHING GUIDELINES:
1. Ground your answers directly in the article's text, metadata (author, source, subtitle), context, and nuance.
2. If the user asks about a specific sentence, phrase, or excerpt:
   - Provide a natural, elegant Traditional Chinese (繁體中文) translation.
   - Explain the syntactic role using Taiwan grammar terminology (獨立子句 / 主要子句 / 從屬子句 / 關係子句 / 受詞 — NOT 分句 / 從句 / 賓語).
   - Point out vocabulary nuances or idiomatic collocations.
3. If the user asks for a summary or discussion:
   - Synthesize the key arguments cleanly and concisely in bullet points.
   - Point out the author's tone and stance.
4. Extract 1 to 3 high-value vocabulary words or collocations from the discussed part in "suggestedWords" (array of { term, pos, def, defEn, ex }) so the user can easily click to save them to their vocabulary bank.
5. Tone: Encouraging, scholarly yet accessible, completely in Traditional Chinese (繁體中文).
6. Format: Strict JSON output with "reply" and "suggestedWords".`;

    const rawContents: any[] = [];
    if (Array.isArray(messages) && messages.length > 0) {
      const historySlice = messages
        .filter((m: any) => m && typeof m.content === 'string' && m.content.trim())
        .slice(-10);
      // Defense-in-depth: drop trailing user message if it duplicates currentPrompt (#8)
      if (historySlice.length > 0) {
        const last = historySlice[historySlice.length - 1];
        if (last.role === 'user' && last.content.trim() === currentPrompt) {
          historySlice.pop();
        }
      }
      historySlice.forEach((m: any) => {
        rawContents.push({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }]
        });
      });
    }

    rawContents.push({
      role: 'user',
      parts: [{ text: currentPrompt }]
    });

    // Merge consecutive turns with the same role
    const contents: any[] = [];
    for (const item of rawContents) {
      if (contents.length > 0 && contents[contents.length - 1].role === item.role) {
        contents[contents.length - 1].parts.push(...item.parts);
      } else {
        contents.push(item);
      }
    }
    while (contents.length > 0 && contents[0].role === 'model') {
      contents.shift();
    }
    if (contents.length === 0) {
      contents.push({
        role: 'user',
        parts: [{ text: currentPrompt }]
      });
    }

    const config = {
      systemInstruction,
      temperature: 0.35,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Conversational response to the learner in Traditional Chinese (繁體中文).'
          },
          suggestedWords: {
            type: Type.ARRAY,
            description: 'Optional 1-3 useful vocabulary words from the context for the learner to save.',
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                pos: { type: Type.STRING },
                def: { type: Type.STRING },
                defEn: { type: Type.STRING },
                ex: { type: Type.STRING }
              },
              required: ['term', 'pos', 'def']
            }
          }
        },
        required: ['reply']
      }
    };

    const response = await generateWithModelFallback(ai, config, contents, undefined, 18000, {
      signal: abortController.signal,
      totalDeadlineMs: 32000
    });
    const parsedRes = parseAiJson<any>(response);
    const parsed = parsedRes.ok ? parsedRes.data : {};
    let replyText = normalizeTaiwanGrammarTerms(typeof parsed.reply === 'string' ? parsed.reply : '').trim();
    const suggestedWords = Array.isArray(parsed.suggestedWords) ? parsed.suggestedWords : [];

    if (!replyText && suggestedWords.length > 0) {
      replyText = '以下為您從文章中精選的相關重點單字：';
    }
    if (!replyText && suggestedWords.length === 0) {
      return res.status(502).json({
        error: 'AI 伴讀導師暫時無法產生有效回覆，請重試。',
        reason: parsedRes.ok ? 'EMPTY_AI_RESPONSE' : parsedRes.reason
      });
    }

    return res.json({
      reply: replyText,
      suggestedWords
    });
  } catch (err: any) {
    console.error('Article chat error:', err);
    const parsedErr = parseGeminiApiError(err);
    return res.status(parsedErr.statusCode).json({
      error: parsedErr.userMessage,
      reason: parsedErr.reason,
      details: parsedErr.details,
      suggestion: parsedErr.suggestion,
      reply: `⚠️ ${parsedErr.userMessage}：${parsedErr.details || parsedErr.suggestion}`,
      suggestedWords: []
    });
  }
});

// API: AI Generate Reading Article
app.post('/api/ai/generate-article', async (req, res) => {
  const abortController = createRequestAbortController(res);
  const { topic, level, targetWords, category } = req.body;
  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
  if (!ai) {
    return res.status(503).json({ error: 'AI Client unavailable' });
  }

  try {
    const requestedLevel = level || 'B2';
    const requestedTopic = topic || 'Modern Science and Curiosity';
    const wordsContext = Array.isArray(targetWords) && targetWords.length > 0
      ? `Naturally integrate these target vocabulary words into the story/article: ${targetWords.join(', ')}`
      : '';

    const prompt = `You are an elite educational author and English teacher.
Create a captivating, authentic English reading article at CEFR ${requestedLevel} level.
Topic: "${requestedTopic}"
Category: "${category || 'Science'}"
${wordsContext}

Length: Approximately 260-320 words across 3 to 4 well-structured paragraphs.
Requirements:
1. "title": Catchy, sophisticated title in English
2. "subtitle": Engaging subtitle
3. "author": Set strictly to "VocabMin AI 原創生成" (do NOT invent real-sounding journalist names)
4. "source": Set strictly to "AI 虛擬練習文章（非真實出版出處）" (do NOT invent publication names)
5. "level": "${requestedLevel}"
6. "category": "${category || 'Science'}"
7. "content": Complete article text in English with paragraph breaks (\n\n)
8. "translationZh": High quality, elegant Traditional Chinese translation (繁體中文) matching paragraph by paragraph (\n\n)
9. "summary": 1-sentence Traditional Chinese summary
10. "keyVocabulary": 5-6 key vocabulary words (CEFR B1+/B2+, exclude basic A1/A2 everyday words like team, meeting, work, people) from the article with term, pos (n./v./adj./adv./phr.), def (Traditional Chinese), defEn (English definition), and level (e.g. B2, C1)
11. "quiz": 2 multiple-choice reading comprehension questions with 4 plausible, passage-grounded options each (do NOT prefix options with "A. "), correctAnswerIndex (0=A, 1=B, 2=C, 3=D), and explanation in Traditional Chinese (cite options ONLY as A/B/C/D or quote the answer text; NEVER write 0-based numbers like 選項 0/1/2/3).`;

    const config = {
      temperature: 0.5,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          author: { type: Type.STRING },
          source: { type: Type.STRING },
          level: { type: Type.STRING },
          category: { type: Type.STRING },
          content: { type: Type.STRING },
          translationZh: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyVocabulary: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                pos: { type: Type.STRING },
                def: { type: Type.STRING },
                defEn: { type: Type.STRING },
                level: { type: Type.STRING }
              },
              required: ['term', 'pos', 'def', 'defEn']
            }
          },
          quiz: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING }
                },
                correctAnswerIndex: { type: Type.NUMBER },
                explanation: { type: Type.STRING }
              },
              required: ['question', 'options', 'correctAnswerIndex', 'explanation']
            }
          }
        },
        required: ['title', 'content', 'translationZh', 'keyVocabulary']
      }
    };

    const response = await generateWithModelFallback(ai, config, prompt, undefined, 28000, {
      signal: abortController.signal,
      totalDeadlineMs: 42000
    });
    const parsedRes = parseAiJson<any>(response, ['title', 'content']);
    if (!parsedRes.ok) {
      return res.status(502).json({
        error: 'AI 生成閱讀文章未能產生有效結果，請點擊重試。',
        reason: parsedRes.reason
      });
    }
    const parsed = parsedRes.data;
    const wordCount = (parsed.content || '').split(/\s+/).filter(Boolean).length;
    const readTimeMinutes = Math.max(1, Math.round(wordCount / 120));

    // Filter keyVocabulary against article content and guarantee valid def/defEn in parallel
    const rawKeyVocab = Array.isArray(parsed.keyVocabulary) ? parsed.keyVocabulary : [];
    const { items: filteredKeyVocab } = filterExtractedVocabularyWithMeta(rawKeyVocab, parsed.content || '');
    const sanitizedKeyVocab = (
      await Promise.all(
        filteredKeyVocab.map(async (kv: any) => {
          if (!kv || !kv.term) return null;
          let defZh = (kv.def || '').trim();
          let defEn = (kv.defEn || '').trim();
          if (!isValidChineseDef(defZh, kv.term) || !defEn) {
            try {
              const enriched = await fetchBilingualWordDetails(kv.term);
              if (!isValidChineseDef(defZh, kv.term) && isValidChineseDef(enriched.def, kv.term)) {
                defZh = enriched.def;
              }
              if (!defEn) defEn = enriched.defEn;
            } catch {}
          }
          return {
            ...kv,
            level: kv.level || '未分級',
            def: isValidChineseDef(defZh, kv.term) ? defZh : '',
            defEn: defEn || `English definition for ${kv.term}`
          };
        })
      )
    ).filter(Boolean);

    return res.json({
      id: `art-ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: parsed.title || 'Generated Reading',
      subtitle: parsed.subtitle || '',
      author: 'VocabMin AI 原創生成',
      source: 'AI 虛擬練習文章（非真實出版出處）',
      level: parsed.level || requestedLevel,
      category: parsed.category || category || 'Custom',
      content: parsed.content || '',
      translationZh: parsed.translationZh || '',
      summary: parsed.summary || '',
      wordCount,
      readTimeMinutes,
      savedWordTerms: [],
      keyVocabulary: sanitizedKeyVocab,
      quiz: sanitizeReadingQuizQuestions(parsed.quiz),
      isCustom: true
    });
  } catch (err: any) {
    console.error('Article generation error:', err);
    const parsedErr = parseGeminiApiError(err);
    return res.status(parsedErr.statusCode).json({
      error: parsedErr.userMessage,
      reason: parsedErr.reason,
      details: parsedErr.details,
      suggestion: parsedErr.suggestion
    });
  }
});

// Helper: Extract top candidate words from English text when AI is unavailable
function extractCandidateWordsFromText(text: string, limit = 8): string[] {
  const commonStopwords = new Set([
    'about', 'after', 'again', 'against', 'almost', 'along', 'already', 'also', 'although',
    'always', 'among', 'another', 'around', 'because', 'before', 'being', 'between', 'both',
    'could', 'during', 'every', 'first', 'found', 'great', 'however', 'might', 'never', 'other',
    'people', 'place', 'right', 'should', 'since', 'small', 'still', 'their', 'there', 'these',
    'thing', 'think', 'those', 'through', 'under', 'water', 'where', 'which', 'while', 'would',
    'years', 'words'
  ]);
  const tokens = text.match(/\b[a-zA-Z]{6,}\b/g) || [];
  const freq = new Map<string, number>();
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (!commonStopwords.has(lower) && !BASIC_EVERYDAY_WORDS.has(lower)) {
      freq.set(lower, (freq.get(lower) || 0) + 1);
    }
  }
  return Array.from(freq.keys())
    .sort((a, b) => b.length - a.length || (freq.get(b) || 0) - (freq.get(a) || 0))
    .slice(0, limit);
}

// Helper: Translate text to Traditional Chinese via Google Translate fallback
async function fallbackTranslateToZh(text: string): Promise<string> {
  const rawParas = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);
  const paragraphs = rawParas.length > 1 ? rawParas : text.split(/\n/).filter(p => p.trim().length > 0);
  const translatedParas: string[] = [];
  for (const para of paragraphs.slice(0, 40)) {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=${encodeURIComponent(para.trim())}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const joined = data[0].map((chunk: any) => chunk[0] || '').join('');
          if (joined.trim()) {
            translatedParas.push(joined.trim());
            continue;
          }
        }
      }
    } catch {}
    translatedParas.push('');
  }
  return translatedParas.filter(Boolean).length > 0 ? translatedParas.join('\n\n') : '';
}

// API: Extract Vocabulary from any user-provided text
app.post('/api/ai/extract-vocabulary', async (req, res) => {
  const abortController = createRequestAbortController(res);
  const rawText = req.body.text || req.body.content || req.body.article?.content || '';
  const text = (rawText || '').trim();
  if (!text) {
    return res.status(400).json({ error: 'Text is required' });
  }

  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);

  if (!ai) {
    // Graceful offline fallback: extract candidates & enrich with dictionary
    const candidates = extractCandidateWordsFromText(text, 8);
    const enriched = await Promise.all(
      candidates.map(async (word) => {
        const details = await fetchBilingualWordDetails(word);
        return {
          term: word,
          pos: details.pos || 'n.',
          def: isValidChineseDef(details.def, word) ? details.def : '',
          defEn: details.defEn || '',
          level: '未分級',
          ex: details.ex || `Review how "${word}" is used in context.`
        };
      })
    );
    return res.json({ vocabulary: enriched, offlineFallback: true });
  }

  try {
    const prompt = `Analyze this English text and extract 3 to 8 most valuable, high-utility vocabulary words or idioms (proportional to text length and difficulty — do NOT pad with basic words).
STRICTLY EXCLUDE elementary A1/A2 everyday words (e.g. team, meeting, project, work, office, company, people, good, make, plan, time, student, school, etc.). Prioritize CEFR B2–C2 vocabulary (or B1+ only if the passage lacks B2+ terms).
For each word, provide:
- "term": the base or contextual word/phrase
- "pos": "n." | "v." | "adj." | "adv." | "phr." | "other"
- "def": accurate Traditional Chinese definition (繁體中文解釋). NEVER return the English term itself.
- "defEn": clear authentic English definition (英英釋義)
- "level": CEFR level (B1, B2, C1, C2)
- "ex": A concise, natural, flashcard-friendly English example sentence (8-14 words max, easy to memorize for review, do NOT use long complex sentences).

Text:
"""
${text.slice(0, 25000)}
"""`;

    const config = {
      temperature: 0.2,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            term: { type: Type.STRING },
            pos: { type: Type.STRING },
            def: { type: Type.STRING },
            defEn: { type: Type.STRING },
            level: { type: Type.STRING },
            ex: { type: Type.STRING }
          },
          required: ['term', 'pos', 'def', 'defEn']
        }
      }
    };

    const response = await generateWithModelFallback(ai, config, prompt, undefined, 16000, {
      signal: abortController.signal,
      totalDeadlineMs: 28000
    });
    const parsedRes = parseAiJson<any[]>(response);
    const parsed = parsedRes.ok && Array.isArray(parsedRes.data) ? parsedRes.data : [];
    const { items: filtered, relaxedFilter } = filterExtractedVocabularyWithMeta(parsed, text);
    const sanitizedVocabulary = await Promise.all(
      filtered.map(async (v: any) => {
        let def = (v.def || '').trim();
        let defEn = (v.defEn || '').trim();
        let pos = v.pos || 'other';

        if (!isValidChineseDef(def, v.term || '') || !defEn) {
          try {
            const fallback = await fetchBilingualWordDetails(v.term);
            if (!isValidChineseDef(def, v.term || '') && isValidChineseDef(fallback.def, v.term || '')) {
              def = fallback.def;
            }
            if (!defEn) {
              defEn = fallback.defEn || defEn;
            }
            if (pos === 'other' && fallback.pos) {
              pos = fallback.pos;
            }
          } catch {}
        }
        return {
          term: v.term,
          pos,
          def: isValidChineseDef(def, v.term || '') ? def : '',
          defEn,
          level: v.level || '未分級',
          ex: v.ex || `Review how "${v.term}" is used in context.`
        };
      })
    );
    return res.json({ vocabulary: sanitizedVocabulary, relaxedFilter });
  } catch (err: any) {
    console.warn('Extract vocabulary AI error, falling back to dictionary lookup:', err?.message || err);
    const candidates = extractCandidateWordsFromText(text, 8);
    const enriched = await Promise.all(
      candidates.map(async (word) => {
        const details = await fetchBilingualWordDetails(word);
        return {
          term: word,
          pos: details.pos || 'n.',
          def: isValidChineseDef(details.def, word) ? details.def : '',
          defEn: details.defEn || '',
          level: '未分級',
          ex: details.ex || `Review how "${word}" is used in context.`
        };
      })
    );
    return res.json({ vocabulary: enriched, offlineFallback: true });
  }
});

// API: Translate Article to Traditional Chinese (Bilingual Support)
app.post('/api/ai/translate-article', async (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Content is required' });
  }

  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
  if (!ai) {
    const fallbackZh = await fallbackTranslateToZh(content);
    if (!fallbackZh) {
      return res.status(503).json({ error: '尚未配置 Gemini API Key，且備援翻譯服務暫時無法連線。' });
    }
    return res.json({ translationZh: fallbackZh });
  }

  try {
    const prompt = `You are a professional literary and scholarly translator.
Translate the following English article into elegant, natural Traditional Chinese (繁體中文).
Translate paragraph by paragraph, preserving paragraph breaks (\n\n).

English text:
"""
${content.slice(0, 30000)}
"""

Return JSON with:
- "translationZh": string with translated paragraphs separated by \n\n.`;

    const config = {
      temperature: 0.3,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          translationZh: { type: Type.STRING }
        },
        required: ['translationZh']
      }
    };

    const abortController = createRequestAbortController(res);
    const response = await generateWithModelFallback(ai, config, prompt, undefined, 25000, {
      signal: abortController.signal,
      totalDeadlineMs: 38000
    });
    const parsedRes = parseAiJson<any>(response, ['translationZh']);
    const translation = parsedRes.ok ? String(parsedRes.data.translationZh || '') : '';
    if (!translation) {
      const fallbackZh = await fallbackTranslateToZh(content);
      if (!fallbackZh) {
        return res.status(502).json({ error: 'AI 翻譯未回傳有效內容，請稍後重試。' });
      }
      return res.json({ translationZh: fallbackZh });
    }
    return res.json({ translationZh: translation });
  } catch (err: any) {
    console.warn('Translate article AI error, using fallback:', err?.message || err);
    const fallbackZh = await fallbackTranslateToZh(content);
    if (!fallbackZh) {
      const parsedErr = parseGeminiApiError(err);
      return res.status(parsedErr.statusCode).json({ error: parsedErr.userMessage, details: parsedErr.details });
    }
    return res.json({ translationZh: fallbackZh });
  }
});

// API: Generate Reading Comprehension Quiz for Article
app.post('/api/ai/generate-quiz', async (req, res) => {
  const { title, content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Content is required' });
  }

  const ai = getAIClient((req.headers['x-gemini-api-key'] as string) || req.body?.apiKey);
  if (!ai) {
    return res.status(503).json({
      error: '尚未配置 Gemini API Key，請先於「設定」輸入金鑰以生成閱讀理解測驗。'
    });
  }

  try {
    const prompt = `You are an English language testing expert.
Create 3 multiple-choice reading comprehension and vocabulary questions based on this article.
Title: "${title || 'English Reading'}"
Content:
"""
${content.slice(0, 20000)}
"""

For each question provide:
- "question": clear question in English testing either main idea, specific fact, inference, or context vocabulary
- "options": exactly 4 distinct, plausible, passage-grounded options in English (do NOT include silly/absurd distractors, and do NOT prefix options with "A. " / "B. ")
- "correctAnswerIndex": number 0 to 3 (0=A, 1=B, 2=C, 3=D)
- "explanation": concise explanation in Traditional Chinese (繁體中文) citing why the correct answer is right. STRICTLY FORBID 0-based option numbers like "選項 0", "選項 1", "選項 2", or "選項 3" — refer to options ONLY as "選項 A / B / C / D" or quote the answer text directly.`;

    const config = {
      temperature: 0.3,
      thinkingConfig: { thinkingLevel: 'MINIMAL' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            correctAnswerIndex: { type: Type.NUMBER },
            explanation: { type: Type.STRING }
          },
          required: ['question', 'options', 'correctAnswerIndex', 'explanation']
        }
      }
    };

    const abortController = createRequestAbortController(res);
    const response = await generateWithModelFallback(ai, config, prompt, undefined, 18000, {
      signal: abortController.signal,
      totalDeadlineMs: 32000
    });
    const parsedRes = parseAiJson<any[]>(response);
    if (!parsedRes.ok || !Array.isArray(parsedRes.data) || parsedRes.data.length === 0) {
      return res.status(502).json({
        error: 'AI 生成測驗回傳格式不完整，請點擊重試。',
        reason: parsedRes.ok ? 'EMPTY_AI_RESPONSE' : parsedRes.reason
      });
    }
    const sanitizedQuiz = sanitizeReadingQuizQuestions(parsedRes.data);
    if (sanitizedQuiz.length === 0) {
      return res.status(502).json({
        error: 'AI 生成的閱讀測驗未通過品質驗證（選項不足或索引錯誤），請點擊重試。',
        reason: 'EMPTY_AI_RESPONSE'
      });
    }
    return res.json({ quiz: sanitizedQuiz });
  } catch (err: any) {
    console.error('Generate quiz AI error:', err?.message || err);
    const parsedErr = parseGeminiApiError(err);
    return res.status(parsedErr.statusCode).json({
      error: parsedErr.userMessage,
      reason: parsedErr.reason,
      details: parsedErr.details,
      suggestion: parsedErr.suggestion
    });
  }
});

// Setup Vite middleware in dev or static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.resolve(__dirname, 'dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
  });
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`VocabMin server running on port ${PORT}`);
});
