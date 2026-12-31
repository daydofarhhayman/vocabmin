/**
 * VocabMin Round 2 Persistent Regression Test Suite
 * Run with: npm test (tsx --test tests/regression.test.ts)
 *
 * Covers P0/P1 pure logic & firestore.rules compliance:
 * - parseBulkText (JSON phonetic/isStarred/lastReview:0, mixed CSV + plain English, A-S1, A-S2)
 * - reconcileLocalAndCloudData (dirty offline edits, newer SRS, offline reset, stats max, dirty settings)
 * - toCloudSafeWord (firestore.rules hasOnly whitelist + deleteField sentinel preservation)
 * - word meta delete/clear/rename lifecycle
 * - cloze.ts (inflections, A-S4 multi-form, A-S6 phrases, leak-proof fallback)
 * - srs.ts (interval=0 upgrade, A-S8 max 1-level decay, A-S9 Hard interval shortening)
 * - sanitizeReadingQuizQuestions (remap after empty filter, drop invalid, 0-based explanation rewrite)
 * - postProcessQuizCoachQuestions (drop invalid/short, inflected stem masking, anti-pattern shuffle)
 * - parseJsonSafe & parseAiJson (B-小2 embedded fence / 1-item array, empty 502 guard)
 * - isSameMeaning (cross-POS exact, substring ratio, parenthetical preservation, safe 'other')
 * - filterExtractedVocabularyWithMeta (source-text grounding, basic word exclusion, A2-only relax)
 * - sanitizeChineseDef (B-小3 idiom preservation + particle stutter fix)
 * - validateWritingClinicResult (upgradedVocabulary grounding + demonstrative drift warning)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION } from '../src/data/changelog';

// Provide a minimal in-memory localStorage stub BEFORE importing storage.ts
const mockStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mockStore.has(k) ? mockStore.get(k)! : null),
  setItem: (k: string, v: string) => {
    mockStore.set(k, String(v));
  },
  removeItem: (k: string) => {
    mockStore.delete(k);
  },
  clear: () => {
    mockStore.clear();
  }
};

import { storage, reconcileLocalAndCloudData, DEFAULT_SETTINGS } from '../src/services/storage';
import { calculateNextReview, applySRSDecay } from '../src/services/srs';
import { generateClozeData, isClozeAnswerCorrect } from '../src/utils/cloze';
import { isSameMeaning } from '../src/utils/meaningDedupe';
import {
  parseJsonSafe,
  parseAiJson,
  sanitizeChineseDef,
  normalizeTaiwanGrammarTerms,
  normalizeOptionNumberReferences,
  stripOptionPrefix,
  sanitizeReadingQuizQuestions,
  postProcessQuizCoachQuestions,
  resolveWordAllMeaningsStatus,
  sanitizeSmartCategorizeGroups,
  filterExtractedVocabularyWithMeta,
  validateWritingClinicResult,
  normalizeApiKeyValue,
  redactSecretFromText,
  classifyMerriamWebsterHttpResponse,
  pickPrimaryMwFailureReason,
  buildMerriamWebsterFallbackSourceLabel
} from '../src/utils/serverHelpers';
import {
  isValidFirestoreDocId,
  mapBulkWordsToParsedItems,
  mapSelectedBatchToPartialWords,
  prepareWordsToAdd,
  sanitizeExtensionWordPayload,
  mergeImportedWords,
  mergeDailyStats
} from '../src/utils/wordBatch';
import {
  executeCloudPullReconciliation,
  executeDeleteCategory,
  executeManualPush,
  executeRenameCategory,
  executeUpdateTermsCategory,
  type CloudPullPayload,
  type SyncAdapter
} from '../src/utils/syncOrchestrator';
import {
  syncInertForElement,
  resolveTabTrapAction,
  type MinimalDomNode
} from '../src/utils/useDialogA11y';
import type { AppSettings, Article, DailyStats, Word } from '../src/types';

function makeWord(overrides: Partial<Word> = {}): Word {
  const now = Date.now();
  return {
    id: overrides.id || 'w-test-1',
    term: overrides.term || 'epiphany',
    pos: overrides.pos || 'n.',
    def: overrides.def || '頓悟',
    defEn: overrides.defEn,
    ex: overrides.ex || 'She had a sudden epiphany.',
    category: overrides.category,
    phonetic: overrides.phonetic,
    isStarred: overrides.isStarred,
    level: overrides.level ?? 0,
    interval: overrides.interval ?? 1,
    easeFactor: overrides.easeFactor ?? 2.5,
    timestamp: overrides.timestamp ?? now,
    lastReview: overrides.lastReview ?? now,
    nextReview: overrides.nextReview ?? now + 86400000
  };
}

// ---------------------------------------------------------------------------
// 1. parseBulkText (#1, #2, A-S1, A-S2)
// ---------------------------------------------------------------------------
test('parseBulkText: JSON preserves phonetic, isStarred, and lastReview: 0', () => {
  const json = JSON.stringify([
    {
      term: 'resilient',
      pos: 'adj.',
      def: '有彈性的',
      phonetic: '/rɪˈzɪljənt/',
      isStarred: true,
      level: 2,
      interval: 14,
      lastReview: 0,
      timestamp: 1700000000000,
      nextReview: 1700500000000
    }
  ]);
  const res = storage.parseBulkText(json);
  assert.equal(res.format, 'json');
  assert.equal(res.added.length, 1);
  assert.equal(res.added[0].phonetic, '/rɪˈzɪljənt/');
  assert.equal(res.added[0].isStarred, true);
  assert.equal(res.added[0].lastReview, 0);
  assert.equal(res.added[0].timestamp, 1700000000000);
});

test('parseBulkText: mixed CSV + plain English list preserves invalidLines (#1)', () => {
  const mixed = 'apple, n., 蘋果\nepiphany, resilient, flibberdaxle';
  const res = storage.parseBulkText(mixed);
  assert.equal(res.format, 'csv');
  assert.equal(res.added.length, 1);
  assert.equal(res.added[0].term, 'apple');
  assert.deepEqual(res.invalidLines, ['epiphany, resilient, flibberdaxle']);
});

test('parseBulkText: valid 2-col CSV "apple, fruit" is NOT rejected (A-S1)', () => {
  const res = storage.parseBulkText('apple, fruit');
  assert.equal(res.added.length, 1);
  assert.equal(res.added[0].term, 'apple');
  assert.equal(res.added[0].def, 'fruit');
  assert.equal(res.invalidLines.length, 0);
});

test('parseBulkText: 3-word plain English list is routed to invalidLines for AI lookup', () => {
  const res = storage.parseBulkText('epiphany, resilient, flibberdaxle');
  assert.equal(res.added.length, 0);
  assert.equal(res.invalidLines.length, 1);
});

test('parseBulkText: multiline quoted CSV keeps record intact (A-S2)', () => {
  const csv = 'word,pos,def,defEn,ex,level,interval,category\napple,n.,"蘋果\n紅色的水果","a round fruit","I ate an ""apple"".",1,3,水果';
  const res = storage.parseBulkText(csv);
  assert.equal(res.added.length, 1);
  assert.equal(res.added[0].def, '蘋果\n紅色的水果');
  assert.equal(res.added[0].ex, 'I ate an "apple".');
  assert.equal(res.added[0].category, '水果');
});

// ---------------------------------------------------------------------------
// 2. reconcileLocalAndCloudData (#3)
// ---------------------------------------------------------------------------
test('reconcileLocalAndCloudData: protects dirty offline edit, newer SRS, offline reset, stats max, and dirty settings', () => {
  const base = 10000;
  const cloudLastSyncedAt = 20000;

  const cloudWords: Word[] = [
    makeWord({ id: 'dirty-edit', term: 'alpha', def: 'old', lastReview: base }),
    makeWord({ id: 'newer-srs', term: 'beta', def: 'same', level: 1, interval: 3, lastReview: 15000 }),
    makeWord({ id: 'offline-reset', term: 'gamma', def: 'reset', level: 3, interval: 60, lastReview: 19000 })
  ];
  const localWords: Word[] = [
    makeWord({ id: 'dirty-edit', term: 'alpha', def: 'edited offline', lastReview: base }),
    makeWord({ id: 'newer-srs', term: 'beta', def: 'same', level: 2, interval: 14, lastReview: 25000 }),
    makeWord({ id: 'offline-reset', term: 'gamma', def: 'reset', level: 0, interval: 1, lastReview: 0 })
  ];

  const rec = reconcileLocalAndCloudData({
    localWords,
    cloudWords,
    localStats: { '2026-12-20': { added: 5, reviewed: 10, quizzes: 2 } },
    cloudStats: { '2026-12-20': { added: 3, reviewed: 12, quizzes: 1 } },
    localSettings: { ...DEFAULT_SETTINGS, darkMode: true, geminiApiKey: 'local-secret' },
    cloudSettings: { darkMode: false, reviewLimit: 50 },
    syncMeta: { dirtyWords: { 'dirty-edit': 25000, 'offline-reset': 26000 }, settingsDirtyAt: 27000 },
    cloudLastSyncedAt
  });

  const byId = new Map(rec.mergedWords.map((w) => [w.id, w]));
  assert.equal(byId.get('dirty-edit')?.def, 'edited offline');
  assert.equal(byId.get('newer-srs')?.level, 2);
  assert.equal(byId.get('offline-reset')?.level, 0);
  assert.equal(byId.get('offline-reset')?.lastReview, 0);
  assert.equal(rec.wordsToPush.length, 3);
  assert.deepEqual(rec.mergedStats['2026-12-20'], { added: 5, reviewed: 12, quizzes: 2 });
  assert.equal(rec.statsNeedPush, true);
  assert.equal(rec.mergedSettings.darkMode, true);
  assert.equal(rec.mergedSettings.geminiApiKey, 'local-secret');
  assert.equal(rec.settingsNeedPush, true);
});

// ---------------------------------------------------------------------------
// 3. toCloudSafeWord (#14) & word meta lifecycle (#15)
// ---------------------------------------------------------------------------
test('toCloudSafeWord: strips forbidden fields and preserves deleteField sentinel for cleared optional fields', () => {
  const allowedKeys = new Set([
    'id', 'term', 'pos', 'def', 'defEn', 'ex', 'category',
    'level', 'interval', 'easeFactor', 'timestamp', 'lastReview', 'nextReview'
  ]);
  const w = makeWord({
    phonetic: '/tɛst/',
    isStarred: true,
    category: undefined,
    defEn: ''
  });
  const safe = storage.toCloudSafeWord({ ...w, updatedAt: 123 } as any, { clearEmptyOptional: true });
  for (const k of Object.keys(safe)) {
    assert.ok(allowedKeys.has(k), `Unexpected key in cloud payload: ${k}`);
  }
  assert.equal('phonetic' in safe, false);
  assert.equal('isStarred' in safe, false);
  assert.equal('updatedAt' in safe, false);
  // deleteField() returns a Firestore FieldValue sentinel object (NOT stripped or turned into {})
  assert.equal(typeof safe.category, 'object');
  assert.notEqual(JSON.stringify(safe.category), '{}', 'deleteField sentinel must not be JSON-stringified');
  assert.equal(typeof safe.defEn, 'object');
});

test('word meta lifecycle: rename and delete clean up sidecar storage (#15)', () => {
  mockStore.clear();
  storage.updateWordMeta('Apple', { phonetic: '/ˈæpəl/', isStarred: true }, 'u1');
  storage.renameWordMeta('Apple', 'Pineapple', 'u1');
  const afterRename = storage.getWordMetaMap('u1');
  assert.equal(afterRename['apple'], undefined);
  assert.equal(afterRename['pineapple']?.isStarred, true);
  assert.equal(afterRename['pineapple']?.phonetic, '/ˈæpəl/');

  storage.deleteWordMeta(['Pineapple'], 'u1');
  assert.equal(storage.getWordMetaMap('u1')['pineapple'], undefined);
  storage.updateWordMeta('Temp', { isStarred: true }, 'u1');
  storage.clearWordMeta('u1');
  assert.deepEqual(storage.getWordMetaMap('u1'), {});
});

// ---------------------------------------------------------------------------
// 4. cloze.ts (inflections, A-S4, A-S6)
// ---------------------------------------------------------------------------
test('cloze.ts: collects multiple matched forms (A-S4) and returns intact fullSentence for phrases (A-S6)', () => {
  const multi = generateClozeData({
    term: 'negotiate',
    pos: 'v.',
    ex: 'They are negotiating now after having negotiated last week.'
  });
  assert.equal(multi.clozeSentence.includes('negotiating'), false);
  assert.equal(multi.clozeSentence.includes('negotiated'), false);
  assert.ok(isClozeAnswerCorrect('negotiate', multi.acceptableAnswers));
  assert.ok(isClozeAnswerCorrect('negotiating', multi.acceptableAnswers));
  assert.ok(isClozeAnswerCorrect('negotiated', multi.acceptableAnswers));

  const phrase = generateClozeData({
    term: 'take off',
    pos: 'phr.',
    ex: 'The plane took off on time.'
  });
  assert.equal(phrase.fullSentence, 'The plane took off on time.');
  assert.equal(phrase.clozeSentence.toLowerCase().includes('took off'), false);

  const fallback = generateClozeData({
    term: 'epiphany',
    pos: 'n.',
    ex: 'This unrelated sentence mentions nothing relevant.'
  });
  assert.equal(fallback.clozeSentence.includes('unrelated'), false);
  assert.equal(fallback.fullSentence.includes('epiphany'), true);
});

// ---------------------------------------------------------------------------
// 5. srs.ts (interval=0 upgrade, A-S8 max 1-level decay, A-S9 Hard interval)
// ---------------------------------------------------------------------------
test('srs.ts: interval=0 upgrades on Good, Hard shortens interval (A-S9), decay steps down max 1 level (A-S8)', () => {
  const newWord = makeWord({ level: 0, interval: 0, easeFactor: 2.5 });
  const goodRes = calculateNextReview(newWord, 2);
  assert.equal(goodRes.level, 1);

  const familiar = makeWord({ level: 2, interval: 20, easeFactor: 2.5 });
  const hardRes = calculateNextReview(familiar, 1);
  assert.ok(hardRes.interval < 20, `Hard should shorten interval, got ${hardRes.interval}`);

  const overdueMastered = makeWord({
    id: 'm1',
    level: 3,
    interval: 60,
    nextReview: Date.now() - 30 * 86400000
  });
  const { updated, count } = applySRSDecay([overdueMastered]);
  assert.equal(count, 1);
  assert.equal(updated[0].level, 2, 'Level 3 overdue >14d must step down at most 1 level to Level 2');
});

// ---------------------------------------------------------------------------
// 6. sanitizeReadingQuizQuestions (#5) & postProcessQuizCoachQuestions (#6)
// ---------------------------------------------------------------------------
test('sanitizeReadingQuizQuestions: remaps index after filtering empty option, drops invalid, rewrites 選項 0', () => {
  const result = sanitizeReadingQuizQuestions([
    {
      question: 'What is true?',
      options: ['', 'Alpha', 'Beta', 'Gamma', 'Delta'],
      correctAnswerIndex: 3, // 'Gamma' in pre-filter array -> index 2 after filtering ''
      explanation: '選項 0 錯誤，正解符合原文。'
    },
    {
      question: 'Bad index',
      options: ['A', 'B', 'C', 'D'],
      correctAnswerIndex: 9,
      explanation: 'invalid'
    },
    {
      question: 'Too few unique options',
      options: ['Same', 'same', 'Beta', 'Gamma'],
      correctAnswerIndex: 0,
      explanation: 'dup'
    }
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].options[result[0].correctAnswerIndex], 'Gamma');
  assert.equal(result[0].explanation.includes('選項 0'), false);
  assert.equal(result[0].explanation.includes('選項 A'), true);
});

test('postProcessQuizCoachQuestions: drops invalid index & <4 options, masks inflections, breaks patterns', () => {
  const qs = postProcessQuizCoachQuestions(
    [
      {
        stemEn: 'They negotiated a fair treaty yesterday.',
        options: ['negotiate', 'abandon', 'consume', 'ignore'],
        correctIndex: 0
      },
      {
        stemEn: 'The invalid question has bad index.',
        options: ['alpha', 'beta', 'gamma', 'delta'],
        correctIndex: 5
      },
      {
        stemEn: 'Only three options here.',
        options: ['one', 'two', 'three'],
        correctIndex: 0
      }
    ],
    () => 0.5
  );
  assert.equal(qs.length, 1);
  assert.equal(qs[0].stemEn.toLowerCase().includes('negotiated'), false);
  assert.ok(qs[0].stemEn.includes('______'));
  assert.equal(qs[0].options[qs[0].correctIndex], 'negotiate');
});

// ---------------------------------------------------------------------------
// 7. parseJsonSafe (B-小2), parseAiJson (#7), sanitizeChineseDef (B-小3), grammar
// ---------------------------------------------------------------------------
test('parseJsonSafe & parseAiJson: handles embedded fence, 1-element array, and empty response', () => {
  const embedded = 'Here is the JSON:\n```json\n[{"a":1}]\n```';
  const arr = parseJsonSafe<any[]>(embedded);
  assert.ok(Array.isArray(arr));
  assert.equal(arr.length, 1);
  assert.equal(arr[0].a, 1);

  const empty = parseAiJson({ text: '   ' });
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.reason, 'EMPTY_AI_RESPONSE');

  const missingField = parseAiJson({ text: '{"title":"Hi","content":""}' }, ['title', 'content']);
  assert.equal(missingField.ok, false);
});

test('sanitizeChineseDef preserves valid idioms (B-小3) and collapses particle stutter', () => {
  assert.equal(sanitizeChineseDef('圓形的的水果'), '圓形的水果');
  assert.equal(sanitizeChineseDef('是是非非'), '是是非非');
  assert.equal(sanitizeChineseDef('了了分明'), '了了分明');
  assert.equal(sanitizeChineseDef('在在皆是'), '在在皆是');
  assert.equal(normalizeTaiwanGrammarTerms('獨立分句與同位語從句'), '獨立子句與同位語子句');
});

// ---------------------------------------------------------------------------
// 8. meaningDedupe (#9), filterExtractedVocabulary (#11), writing clinic (#13)
// ---------------------------------------------------------------------------
test('isSameMeaning: allows cross-POS, short substring, distinct parentheses, and safe other', () => {
  assert.equal(isSameMeaning({ pos: 'v.', def: '記錄' }, { pos: 'n.', def: '記錄' }), false);
  assert.equal(isSameMeaning({ pos: 'n.', def: '行' }, { pos: 'n.', def: '銀行' }), false);
  assert.equal(isSameMeaning({ pos: 'n.', def: '蘋果（公司）' }, { pos: 'n.', def: '蘋果（水果）' }), false);
  assert.equal(isSameMeaning({ pos: 'other', def: '公司；夥伴' }, { pos: 'other', def: '公司；企業' }), false);
  assert.equal(isSameMeaning({ pos: 'n.', def: '蘋果；蘋果樹' }, { pos: 'n.', def: '蘋果；蘋果樹' }), true);
});

test('filterExtractedVocabularyWithMeta: grounds terms in sourceText and drops basic words', () => {
  const source = 'The resilient team reached a remarkable epiphany during the meeting.';
  const res = filterExtractedVocabularyWithMeta(
    [
      { term: 'team', level: 'A1' },
      { term: 'meeting', level: 'A2' },
      { term: 'epiphany', level: 'C1' },
      { term: 'hallucinatedword', level: 'C1' }
    ],
    source
  );
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].term, 'epiphany');
  assert.equal(res.relaxedFilter, false);
});

test('validateWritingClinicResult: drops ungrounded upgradedVocabulary and flags demonstrative drift', () => {
  const checked = validateWritingClinicResult('I like this apple very much.', {
    overallCommentZh: '不錯的句子。',
    correctedVersion: { text: 'I really like these apples.' },
    nativeNaturalVersion: { text: 'I really enjoy these apples.' },
    advancedC1Version: { text: 'I am particularly fond of these apples.' },
    diagnostics: [],
    upgradedVocabulary: [
      { term: 'particularly' },
      { term: 'nonexistentterm' }
    ]
  });
  assert.equal(checked.upgradedVocabulary.length, 1);
  assert.equal(checked.upgradedVocabulary[0].term, 'particularly');
  assert.ok(checked.qualityWarnings.length >= 2);
});

// ---------------------------------------------------------------------------
// 9. Round 3 Severe #1: Batch JSON/CSV import SRS passthrough end-to-end
// ---------------------------------------------------------------------------
test('Round 3 #1: batch import preserves SRS fields through UI mapper pipeline', () => {
  const json = JSON.stringify([
    {
      term: 'ubiquitous',
      pos: 'adj.',
      def: '無所不在的',
      phonetic: '/juːˈbɪkwɪtəs/',
      isStarred: true,
      level: 3,
      interval: 45,
      easeFactor: 2.75,
      timestamp: 1700000000000,
      lastReview: 1700100000000,
      nextReview: 1704000000000
    }
  ]);
  const parsed = storage.parseBulkText(json);
  assert.equal(parsed.added.length, 1);

  const uiItems = mapBulkWordsToParsedItems(parsed.added, new Set());
  const partials = mapSelectedBatchToPartialWords(uiItems, '學術');
  const { created } = prepareWordsToAdd(partials, [], 1710000000000);

  assert.equal(created.length, 1);
  assert.equal(created[0].term, 'ubiquitous');
  assert.equal(created[0].category, '學術');
  assert.equal(created[0].phonetic, '/juːˈbɪkwɪtəs/');
  assert.equal(created[0].isStarred, true);
  assert.equal(created[0].level, 3);
  assert.equal(created[0].interval, 45);
  assert.equal(created[0].easeFactor, 2.75);
  assert.equal(created[0].timestamp, 1700000000000);
  assert.equal(created[0].lastReview, 1700100000000);
  assert.equal(created[0].nextReview, 1704000000000);
});

// ---------------------------------------------------------------------------
// 10. Round 3 Severe #2: Tombstones, cross-device delete, and clear-all sync
// ---------------------------------------------------------------------------
test('Round 3 #2: reconcileLocalAndCloudData handles tombstones, remote delete, remote clear-all, and pendingClearAt', () => {
  // (a) Local tombstone suppresses cloud word and schedules cloud deletion
  const tomb = reconcileLocalAndCloudData({
    localWords: [],
    cloudWords: [makeWord({ id: 'del-1', term: 'gone', timestamp: 10000 })],
    localStats: {},
    cloudStats: {},
    localSettings: DEFAULT_SETTINGS,
    cloudSettings: {},
    syncMeta: { dirtyWords: {}, deletedIds: { 'del-1': 20000 } },
    cloudLastSyncedAt: 15000,
    cloudHasSynced: true,
    cloudLastClearedAt: 0
  });
  assert.equal(tomb.mergedWords.length, 0);
  assert.deepEqual(tomb.wordIdsToDeleteFromCloud, ['del-1']);

  // (b) Cross-device delete removes non-dirty local word absent from synced cloud
  const remoteDel = reconcileLocalAndCloudData({
    localWords: [makeWord({ id: 'rem-del', term: 'old', timestamp: 10000 })],
    cloudWords: [],
    localStats: {},
    cloudStats: {},
    localSettings: DEFAULT_SETTINGS,
    cloudSettings: {},
    syncMeta: { dirtyWords: {} },
    cloudLastSyncedAt: 20000,
    cloudHasSynced: true,
    cloudLastClearedAt: 0
  });
  assert.equal(remoteDel.mergedWords.length, 0);
  assert.equal(remoteDel.wordsToPush.length, 0);

  // (c) Remote clear-all clears older non-dirty local words
  const remoteClear = reconcileLocalAndCloudData({
    localWords: [makeWord({ id: 'old-1', term: 'before', timestamp: 10000 })],
    cloudWords: [],
    localStats: {},
    cloudStats: {},
    localSettings: DEFAULT_SETTINGS,
    cloudSettings: {},
    syncMeta: { dirtyWords: {} },
    cloudLastSyncedAt: 30000,
    cloudHasSynced: true,
    cloudLastClearedAt: 25000
  });
  assert.equal(remoteClear.mergedWords.length, 0);

  // (d) Local pendingClearAt wipes older cloud words and sets needsCloudClear
  const localClear = reconcileLocalAndCloudData({
    localWords: [],
    cloudWords: [makeWord({ id: 'stale-cloud', term: 'stale', timestamp: 10000 })],
    localStats: {},
    cloudStats: {},
    localSettings: DEFAULT_SETTINGS,
    cloudSettings: {},
    syncMeta: { dirtyWords: {}, pendingClearAt: 40000 },
    cloudLastSyncedAt: 30000,
    cloudHasSynced: true,
    cloudLastClearedAt: 0
  });
  assert.equal(localClear.mergedWords.length, 0);
  assert.equal(localClear.needsCloudClear, true);
});

// ---------------------------------------------------------------------------
// 11. Round 3 Severe #3 & Moderate #4: Full-word payload + content-based dirty
// ---------------------------------------------------------------------------
test('Round 3 #3: toCloudSafeWord always preserves term and deletes cleared ex/category', () => {
  const wordWithClearedEx: Word = {
    ...makeWord({ id: 'cat-1', term: 'lucid', def: '清晰的', category: undefined }),
    ex: ''
  };
  const safe = storage.toCloudSafeWord(wordWithClearedEx, { clearEmptyOptional: true });
  assert.equal(safe.term, 'lucid');
  assert.equal(typeof safe.ex, 'object');
  assert.notEqual(JSON.stringify(safe.ex), '{}');
  assert.equal(typeof safe.category, 'object');
  assert.notEqual(JSON.stringify(safe.category), '{}');
});

test('Round 3 #4: content-based dirty check resists clock skew and clears already-synced dirty IDs', () => {
  const diffCloud = makeWord({ id: 'skew-1', term: 'focus', def: 'cloud def', lastReview: 999999 });
  const diffLocal = makeWord({ id: 'skew-1', term: 'focus', def: 'local def', lastReview: 1000 });
  const sameCloud = makeWord({ id: 'same-1', term: 'calm', def: '平靜的', lastReview: 5000 });
  const sameLocal = makeWord({ id: 'same-1', term: 'calm', def: '平靜的', lastReview: 5000 });

  const rec = reconcileLocalAndCloudData({
    localWords: [diffLocal, sameLocal],
    cloudWords: [diffCloud, sameCloud],
    localStats: {},
    cloudStats: {},
    localSettings: DEFAULT_SETTINGS,
    cloudSettings: {},
    syncMeta: { dirtyWords: { 'skew-1': 500, 'same-1': 500 } },
    cloudLastSyncedAt: 999999999,
    cloudHasSynced: true,
    cloudLastClearedAt: 0
  });
  const byId = new Map(rec.mergedWords.map((w) => [w.id, w]));
  assert.equal(byId.get('skew-1')?.def, 'local def');
  assert.ok(rec.wordsToPush.some((w) => w.id === 'skew-1'));
  assert.ok(rec.alreadySyncedDirtyWordIds.includes('same-1'));
});

// ---------------------------------------------------------------------------
// 12. Round 3 Moderate #7 & #8: ID collision, clamping, extension sanitize, meta clear
// ---------------------------------------------------------------------------
test('Round 3 #7: prepareWordsToAdd regenerates colliding IDs & clamps SRS; sanitizeExtensionWordPayload validates', () => {
  const existing = [makeWord({ id: 'dup-id', term: 'existing', def: '既有' })];
  const { created } = prepareWordsToAdd(
    [
      {
        id: 'dup-id',
        term: 'fresh',
        pos: 'adj.',
        def: '新鮮的',
        level: 99,
        interval: -5,
        easeFactor: 0.2
      }
    ],
    existing,
    1710000000000
  );
  assert.equal(created.length, 1);
  assert.notEqual(created[0].id, 'dup-id');
  assert.equal(created[0].level, 3);
  assert.equal(created[0].interval, 1);
  assert.equal(created[0].easeFactor, 1.3);

  assert.equal(sanitizeExtensionWordPayload({ term: '', def: 'empty' }), null);
  assert.equal(sanitizeExtensionWordPayload({ term: 'x'.repeat(201), def: 'too long' }), null);
  const validExt = sanitizeExtensionWordPayload({ term: '  serendipity ', def: ' 意外發現 ', pos: 'noun' });
  assert.ok(validExt);
  assert.equal(validExt?.term, 'serendipity');
  assert.equal(validExt?.def, '意外發現');
  assert.equal(validExt?.pos, 'n.');
});

test('Round 3 #8: clearing phonetic in updateWordMeta clears cached wordAnalyses phonetic', () => {
  mockStore.clear();
  const uid = 'u-phonetic';
  const cacheKey = `vocabmin_word_analyses_v1_${uid}`;
  mockStore.set(cacheKey, JSON.stringify({ epiphany: { term: 'epiphany', phonetic: '/ɪˈpɪfəni/' } }));
  storage.updateWordMeta('epiphany', { phonetic: '' }, uid);
  const after = JSON.parse(mockStore.get(cacheKey) || '{}');
  assert.equal(after.epiphany.phonetic, undefined);
});

// ---------------------------------------------------------------------------
// 13. Round 3 Moderate #12 & Smalls: stripOptionPrefix, parseBulkText, quiz & clinic
// ---------------------------------------------------------------------------
test('Round 3 #12: stripOptionPrefix preserves "A dog runs" and strips punctuated prefixes', () => {
  assert.equal(stripOptionPrefix('A dog runs'), 'A dog runs');
  assert.equal(stripOptionPrefix('A. apple'), 'apple');
  assert.equal(stripOptionPrefix('B) banana'), 'banana');
  assert.equal(stripOptionPrefix('C、cat'), 'cat');
  assert.equal(stripOptionPrefix('D: dog'), 'dog');
});

test('Round 3 smalls: parseBulkText leading blank, 3-col English CSV, null lastReview, negative easeFactor', () => {
  const withBlankHeader = '\nword,pos,def\nclarity,n.,清晰';
  const res1 = storage.parseBulkText(withBlankHeader);
  assert.equal(res1.added.length, 1);
  assert.equal(res1.added[0].term, 'clarity');

  const engCsv = 'apple, red fruit, eat it';
  const res2 = storage.parseBulkText(engCsv);
  assert.equal(res2.added.length, 1);
  assert.equal(res2.added[0].term, 'apple');
  assert.equal(res2.added[0].def, 'red fruit');
  assert.equal(res2.added[0].ex, 'eat it');

  const badNums = JSON.stringify([
    { term: 'test', def: '測試', lastReview: null, easeFactor: -3 }
  ]);
  const res3 = storage.parseBulkText(badNums);
  assert.equal(res3.added.length, 1);
  // parseFiniteNumber(null) -> undefined -> defaults to current timestamp (not epoch 0)
  assert.ok(res3.added[0].lastReview > 1700000000000);
  assert.equal(res3.added[0].easeFactor, 2.5);
});

test('Round 3 smalls: quiz 1-based rewrite, targetTerm leak drop, grammar norm, and sensory adjective warning', () => {
  const q1 = sanitizeReadingQuizQuestions([
    {
      question: 'Which is best?',
      options: ['A', 'B', 'C', 'D'],
      correctAnswerIndex: 3,
      explanation: '選項 4 是唯一符合段落主旨的說法。'
    }
  ]);
  assert.equal(q1.length, 1);
  assert.ok(q1[0].explanation.includes('選項 D'));

  const coach = postProcessQuizCoachQuestions(
    [
      {
        stemEn: 'She offered a vivid ______ about the vivid scene.',
        options: ['account', 'ignore', 'abandon', 'cancel'],
        correctIndex: 0,
        targetTerm: 'vivid',
        explanationZh: '獨立分句與主要分句呼應。'
      },
      {
        stemEn: 'They tried to ______ the treaty last year.',
        options: ['ratify', 'abandon', 'ignore', 'cancel'],
        correctIndex: 0,
        explanationZh: '獨立分句中需要及物動詞。'
      }
    ],
    () => 0.25
  );
  // Both pass only if targetTerm is masked cleanly; verify no Mainland grammar terms remain
  assert.ok(coach.length >= 1);
  assert.ok(coach.every((q) => !q.explanationZh?.includes('獨立分句')));
  assert.ok(coach.every((q) => q.explanationZh?.includes('獨立子句')));

  const sensory = validateWritingClinicResult('I ate an apple.', {
    overallCommentZh: '句構正確。',
    correctedVersion: { text: 'I ate a crisp juicy apple.' },
    nativeNaturalVersion: { text: 'I ate an apple.' },
    advancedC1Version: { text: 'I enjoyed an apple.' },
    diagnostics: [],
    upgradedVocabulary: []
  });
  assert.ok(sensory.qualityWarnings.some((w) => w.includes('感官形容詞')));
});

// ---------------------------------------------------------------------------
// 14. Round 4 Integration Helper: In-Memory Cloud Store backed by REAL storage SyncMeta
// ---------------------------------------------------------------------------
function createMockCloudHarness(initial?: {
  words?: Word[];
  stats?: DailyStats;
  settings?: AppSettings;
  articles?: Article[];
  lastSyncedAt?: number;
  hasSynced?: boolean;
  lastClearedAt?: number;
}) {
  const cloudWords = new Map<string, Word>();
  for (const w of initial?.words || []) cloudWords.set(w.id, { ...w });
  let cloudStats: DailyStats | undefined = initial?.stats ? { ...initial.stats } : undefined;
  let cloudSettings: AppSettings | undefined = initial?.settings ? { ...initial.settings } : undefined;
  let cloudArticles: Article[] | undefined = initial?.articles ? [...initial.articles] : undefined;
  let lastSyncedAt = initial?.lastSyncedAt ?? 0;
  let hasSynced = initial?.hasSynced ?? false;
  let lastClearedAt = initial?.lastClearedAt ?? 0;

  let failSettingsSave = false;
  let failWordsSave = false;
  let renameHook: (() => Promise<void>) | null = null;
  let syncToCloudHook: (() => void) | null = null;

  const adapter: SyncAdapter = {
    syncFromCloud: async (): Promise<CloudPullPayload> => ({
      words: Array.from(cloudWords.values()).map((w) => ({ ...w })),
      stats: cloudStats ? { ...cloudStats } : undefined,
      settings: cloudSettings ? { ...cloudSettings } : undefined,
      articles: cloudArticles ? [...cloudArticles] : undefined,
      lastSyncedAt,
      hasSynced,
      lastClearedAt
    }),
    syncToCloud: async (words, stats, settings, articles, _hc, _rs, _uid, opts) => {
      if (!opts?.forceOverwrite && opts?.expectedLastSyncedAt !== undefined && lastSyncedAt > opts.expectedLastSyncedAt) {
        return {
          success: false,
          wordCount: 0,
          conflict: true,
          code: 'sync-conflict',
          error: 'conflict'
        };
      }
      if (syncToCloudHook) syncToCloudHook();
      cloudWords.clear();
      for (const w of words) cloudWords.set(w.id, { ...w });
      cloudStats = { ...stats };
      cloudSettings = { ...settings };
      if (articles) cloudArticles = [...articles];
      lastSyncedAt = Math.max(Date.now(), lastSyncedAt + 1);
      hasSynced = true;
      return { success: true, wordCount: words.length, lastSyncedAt };
    },
    clearCloudWords: async (_uid, opts) => {
      const cutoff = opts?.clearBeforeTimestamp ?? Date.now();
      for (const [id, w] of Array.from(cloudWords.entries())) {
        if ((w.timestamp || 0) <= cutoff) {
          cloudWords.delete(id);
        }
      }
      lastClearedAt = Math.max(lastClearedAt, cutoff);
      lastSyncedAt = Math.max(Date.now(), lastSyncedAt + 1);
      hasSynced = true;
      return true;
    },
    deleteCloudWordsByIds: async (ids) => {
      for (const id of ids) cloudWords.delete(id);
      lastSyncedAt = Math.max(Date.now(), lastSyncedAt + 1);
      return true;
    },
    upsertCloudWords: async (words) => {
      if (failWordsSave) return false;
      for (const w of words) cloudWords.set(w.id, { ...w });
      lastSyncedAt = Math.max(Date.now(), lastSyncedAt + 1);
      hasSynced = true;
      return true;
    },
    saveCloudStats: async (stats) => {
      cloudStats = { ...stats };
      return true;
    },
    saveCloudSettings: async (settings) => {
      if (failSettingsSave) return false;
      cloudSettings = { ...settings };
      return true;
    },
    saveCloudArticles: async (articles) => {
      cloudArticles = [...articles];
    },
    saveCloudHomeConfig: async () => {},
    saveCloudReaderSettings: async () => {},
    renameCloudCategory: async (_oldCat, _newCat, affected) => {
      if (renameHook) await renameHook();
      if (failWordsSave) return false;
      for (const w of affected) cloudWords.set(w.id, { ...w });
      return true;
    },
    deleteCloudCategory: async (_cat, affected) => {
      if (failWordsSave) return false;
      for (const w of affected) cloudWords.set(w.id, { ...w });
      return true;
    },
    batchUpdateCloudWordsCategory: async (affected) => {
      if (failWordsSave) return false;
      for (const w of affected) cloudWords.set(w.id, { ...w });
      return true;
    },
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
    saveLocalHomeConfig: () => {},
    saveLocalReaderSettings: (rs, uid) => storage.saveLocalReaderSettings(rs, uid),
    getLocalReaderSettings: (uid) => storage.getLocalReaderSettings(uid),
    applyDecay: (w) => ({ updated: w, count: 0, decayedWords: [] }),
    mergeArticles: (local, cloud) => {
      const map = new Map<string, Article>();
      for (const a of cloud) map.set(a.id, a);
      for (const a of local) if (!map.has(a.id)) map.set(a.id, a);
      return { merged: Array.from(map.values()), changed: map.size !== cloud.length };
    }
  };

  return {
    adapter,
    get cloudWords() { return cloudWords; },
    get cloudStats() { return cloudStats; },
    get cloudSettings() { return cloudSettings; },
    get lastSyncedAt() { return lastSyncedAt; },
    get lastClearedAt() { return lastClearedAt; },
    setFailSettingsSave: (v: boolean) => { failSettingsSave = v; },
    setFailWordsSave: (v: boolean) => { failWordsSave = v; },
    setRenameHook: (fn: (() => Promise<void>) | null) => { renameHook = fn; },
    setSyncToCloudHook: (fn: (() => void) | null) => { syncToCloudHook = fn; }
  };
}

// ---------------------------------------------------------------------------
// 15. Round 4 S-A1 & M-A5: Manual Pull preserves dirty/tombstones/stats & missing settings doc
// ---------------------------------------------------------------------------
test('Round 4 S-A1 & M-A5: manual pull reconciles tombstones, dirty words, higher stats, and missing cloud settings', async () => {
  mockStore.clear();
  const uid = 'u-pull-1';
  storage.markWordsDirty(['dirty-local'], uid);
  storage.markWordsDeleted(['tomb-1'], uid);
  const settingsTs = storage.markSettingsDirty(uid);
  storage.markStatsDirty(uid);

  const h = createMockCloudHarness({
    words: [
      makeWord({ id: 'tomb-1', term: 'deleted', def: 'should vanish', timestamp: 1000 }),
      makeWord({ id: 'dirty-local', term: 'alpha', def: 'cloud old', timestamp: 1000 })
    ],
    stats: { '2026-12-20': { added: 1, reviewed: 5, quizzes: 0 } },
    settings: undefined, // Missing cloud settings doc (M-A5)
    lastSyncedAt: 2000,
    hasSynced: true
  });
  h.setFailSettingsSave(true);

  let appliedWords: Word[] = [];
  let appliedStats: DailyStats = {};
  const res1 = await executeCloudPullReconciliation({
    uid,
    adapter: h.adapter,
    getLocalSnapshot: () => ({
      words: [makeWord({ id: 'dirty-local', term: 'alpha', def: 'local edited', timestamp: 1000 })],
      stats: { '2026-12-20': { added: 4, reviewed: 2, quizzes: 1 } },
      settings: { ...DEFAULT_SETTINGS, darkMode: true, geminiApiKey: 'local-only' },
      articles: []
    }),
    onApplyLocalState: (st) => {
      appliedWords = st.words;
      appliedStats = st.stats;
    }
  });

  assert.equal(res1.ok, true);
  assert.equal(res1.cloudError, true); // settings save failed
  assert.equal(appliedWords.length, 1);
  assert.equal(appliedWords[0].def, 'local edited');
  assert.equal(h.cloudWords.has('tomb-1'), false, 'Tombstoned word must be deleted from cloud');
  assert.deepEqual(appliedStats['2026-12-20'], { added: 4, reviewed: 5, quizzes: 1 });
  assert.deepEqual(h.cloudStats?.['2026-12-20'], { added: 4, reviewed: 5, quizzes: 1 });
  // M-A5: settingsDirtyAt MUST remain intact when cloud settings doc was missing and save failed
  assert.equal(storage.getSyncMeta(uid).settingsDirtyAt, settingsTs);

  // Retry succeeds -> clears settingsDirtyAt
  h.setFailSettingsSave(false);
  await executeCloudPullReconciliation({
    uid,
    adapter: h.adapter,
    getLocalSnapshot: () => ({
      words: appliedWords,
      stats: appliedStats,
      settings: { ...DEFAULT_SETTINGS, darkMode: true, geminiApiKey: 'local-only' },
      articles: []
    }),
    onApplyLocalState: () => {}
  });
  assert.equal(storage.getSyncMeta(uid).settingsDirtyAt, undefined);
  assert.equal(h.cloudSettings?.darkMode, true);
});

// ---------------------------------------------------------------------------
// 16. Round 4 M-A1 & M-A4: Manual Push conflict guard & mid-await dirty race
// ---------------------------------------------------------------------------
test('Round 4 M-A1 & M-A4: manual push aborts on remote conflict and preserves mid-await concurrent edit', async () => {
  mockStore.clear();
  const uid = 'u-push-1';
  storage.setLastCloudSyncedAt(1000, uid);
  storage.markWordsDirty(['w1'], uid);

  const h = createMockCloudHarness({
    words: [makeWord({ id: 'remote-new', term: 'other', def: 'device B', timestamp: 2000 })],
    lastSyncedAt: 2000, // newer than local expectedLastSyncedAt=1000
    hasSynced: true
  });

  const conflictRes = await executeManualPush({
    uid,
    adapter: h.adapter,
    words: [makeWord({ id: 'w1', term: 'stale', def: 'local', timestamp: 500 })],
    stats: {},
    settings: DEFAULT_SETTINGS
  });
  assert.equal(conflictRes.success, false);
  assert.equal(conflictRes.conflict, true);
  assert.equal(h.cloudWords.has('remote-new'), true, 'Conflict must NOT overwrite cloud');
  assert.ok(storage.getSyncMeta(uid).dirtyWords['w1'] !== undefined, 'Conflict must preserve dirty flag');

  // Now align expectedLastSyncedAt and simulate a concurrent edit on w1 during push
  storage.setLastCloudSyncedAt(2000, uid);
  let concurrentTs = 0;
  h.setSyncToCloudHook(() => {
    concurrentTs = storage.markWordsDirty(['w1'], uid);
  });

  const okRes = await executeManualPush({
    uid,
    adapter: h.adapter,
    words: [makeWord({ id: 'w1', term: 'stale', def: 'v1', timestamp: 500 })],
    stats: {},
    settings: DEFAULT_SETTINGS
  });
  assert.equal(okRes.success, true);
  assert.equal(storage.getSyncMeta(uid).dirtyWords['w1'], concurrentTs, 'Concurrent edit during push MUST stay dirty');
});

// ---------------------------------------------------------------------------
// 17. Round 4 M-A2: pendingClear deletes only pre-clear words, keeps Device-B newer word
// ---------------------------------------------------------------------------
test('Round 4 M-A2: pendingClear preserves cloud words added after pendingClearAt and sets lastClearedAt=pendingClearAt', async () => {
  mockStore.clear();
  const uid = 'u-clear-1';
  const clearTs = 50000;
  mockStore.set(`vocabmin_sync_meta_${uid}`, JSON.stringify({ dirtyWords: {}, deletedIds: {}, pendingClearAt: clearTs }));

  const h = createMockCloudHarness({
    words: [
      makeWord({ id: 'old-pre', term: 'old', def: 'before clear', timestamp: 10000 }),
      makeWord({ id: 'device-b-new', term: 'newer', def: 'after clear', timestamp: 60000 })
    ],
    lastSyncedAt: 60000,
    hasSynced: true
  });

  const postClearLocal = makeWord({ id: 'local-after', term: 'fresh', def: 'added after clear', timestamp: 55000 });
  const res = await executeCloudPullReconciliation({
    uid,
    adapter: h.adapter,
    getLocalSnapshot: () => ({
      words: [postClearLocal],
      stats: {},
      settings: DEFAULT_SETTINGS,
      articles: []
    }),
    onApplyLocalState: () => {}
  });

  assert.equal(res.pendingClearRan, true);
  assert.equal(h.cloudWords.has('old-pre'), false);
  assert.equal(h.cloudWords.has('device-b-new'), true, 'Device-B word added after pendingClearAt MUST survive');
  assert.equal(h.cloudWords.has('local-after'), true);
  assert.equal(h.lastClearedAt, clearTs, 'lastClearedAt must equal pendingClearAt, NOT reconnect Date.now()');
  assert.equal(storage.getSyncMeta(uid).pendingClearAt, undefined);
});

// ---------------------------------------------------------------------------
// 18. Round 4 M-A4: Category dirty handlers (partial failure + mid-await race)
// ---------------------------------------------------------------------------
test('Round 4 M-A4: category dirty handlers handle partial failures and mid-await word edits', async () => {
  mockStore.clear();
  const uid = 'u-cat-1';
  const w1 = makeWord({ id: 'w1', term: 'one', def: '一', category: '工作' });
  const w2 = makeWord({ id: 'w2', term: 'two', def: '二', category: '工作' });

  const h = createMockCloudHarness({ words: [w1, w2], hasSynced: true });

  // Partial failure: wordsOk=false, settingsOk=true -> settings cleared, words stay dirty
  h.setFailWordsSave(true);
  const delRes = await executeDeleteCategory({
    uid,
    adapter: h.adapter,
    category: '工作',
    nextSettings: { ...DEFAULT_SETTINGS, customCategories: [] },
    affectedWords: [{ ...w1, category: undefined }, { ...w2, category: undefined }]
  });
  assert.equal(delRes.wordsOk, false);
  assert.equal(delRes.settingsOk, true);
  assert.equal(storage.getSyncMeta(uid).settingsDirtyAt, undefined);
  assert.ok(storage.getSyncMeta(uid).dirtyWords['w1'] !== undefined);
  assert.ok(storage.getSyncMeta(uid).dirtyWords['w2'] !== undefined);

  // Mid-await race during rename: w1 edited concurrently stays dirty, untouched w2 clears
  h.setFailWordsSave(false);
  let concurrentW1Ts = 0;
  h.setRenameHook(async () => {
    concurrentW1Ts = storage.markWordsDirty(['w1'], uid);
  });
  const renRes = await executeRenameCategory({
    uid,
    adapter: h.adapter,
    oldName: '工作',
    newName: '職場',
    nextSettings: { ...DEFAULT_SETTINGS, customCategories: ['職場'] },
    affectedWords: [{ ...w1, category: '職場' }, { ...w2, category: '職場' }]
  });
  assert.equal(renRes.wordsOk, true);
  assert.equal(renRes.settingsOk, true);
  assert.equal(storage.getSyncMeta(uid).dirtyWords['w1'], concurrentW1Ts);
  assert.equal(storage.getSyncMeta(uid).dirtyWords['w2'], undefined);

  // Batch update category clears dirty on success
  h.setRenameHook(null);
  storage.clearDirtyWords(['w1'], uid);
  const batchOk = await executeUpdateTermsCategory({
    uid,
    adapter: h.adapter,
    affectedWords: [{ ...w1, category: '商業' }],
    newCategory: '商業',
    terms: ['one']
  });
  assert.equal(batchOk, true);
  assert.equal(storage.getSyncMeta(uid).dirtyWords['w1'], undefined);
});

// ---------------------------------------------------------------------------
// 19. Round 4 M-A6 & M-A7: importJSON (SRS timestamp rule, ID match, invalid IDs, dedupe, O(N))
// ---------------------------------------------------------------------------
test('Round 4 M-A6 & M-A7: mergeImportedWords, isValidFirestoreDocId, mergeDailyStats, and 2k O(N) perf', () => {
  assert.equal(isValidFirestoreDocId('valid-id_123'), true);
  assert.equal(isValidFirestoreDocId('a/b'), false);
  assert.equal(isValidFirestoreDocId('.'), false);
  assert.equal(isValidFirestoreDocId('..'), false);
  assert.equal(isValidFirestoreDocId('__reserved__'), false);
  assert.equal(isValidFirestoreDocId('x'.repeat(201)), false);

  const current: Word[] = [
    makeWord({ id: 'keep-newer-srs', term: 'alpha', pos: 'n.', def: '舊釋義', level: 1, interval: 3, lastReview: 50000 }),
    makeWord({ id: 'update-me', term: 'beta', pos: 'n.', def: '舊', level: 1, interval: 3, lastReview: 10000 })
  ];

  const incoming = [
    // Higher level (3) BUT older lastReview (20000 < 50000) -> MUST NOT overwrite SRS
    { id: 'keep-newer-srs', term: 'alpha', pos: 'n.', def: '新釋義', level: 3, interval: 60, lastReview: 20000 },
    // Strictly newer lastReview (90000 > 10000) + changed term/pos/def -> MUST update all
    { id: 'update-me', term: 'beta-renamed', pos: 'v.', def: '新', level: 2, interval: 14, lastReview: 90000 },
    // Duplicate entry in same file for new word -> count added=1, updated=0
    { id: 'bad/id', term: 'gamma', pos: 'adj.', def: '伽瑪' },
    { id: 'bad/id', term: 'gamma', pos: 'adj.', def: '伽瑪', phonetic: '/ˈɡæmə/' }
  ];

  const res = mergeImportedWords(incoming, current, 100000);
  const byId = new Map(res.merged.map((w) => [w.id, w]));

  assert.equal(byId.get('keep-newer-srs')?.level, 1, 'Older backup with higher level must NOT overwrite newer SRS');
  assert.equal(byId.get('keep-newer-srs')?.def, '新釋義', 'ID match updates def');
  assert.equal(byId.get('update-me')?.term, 'beta-renamed', 'ID match updates term');
  assert.equal(byId.get('update-me')?.pos, 'v.', 'ID match updates pos');
  assert.equal(byId.get('update-me')?.level, 2, 'Newer lastReview adopts SRS');
  assert.equal(res.renamedTerms.length, 1);
  assert.deepEqual(res.renamedTerms[0], { oldTerm: 'beta', newTerm: 'beta-renamed' });
  assert.equal(res.importedCount, 1);
  assert.equal(res.updatedCount, 2, 'Newly added duplicate must NOT inflate updatedCount');
  assert.ok(res.merged.every((w) => isValidFirestoreDocId(w.id)));

  // Linear O(N) check for 2,000 imported words
  const bigBatch = Array.from({ length: 2000 }, (_, i) => ({
    id: `bulk-${i}`,
    term: `term${i}`,
    pos: 'n.',
    def: `釋義${i}`
  }));
  const t0 = Date.now();
  const bigRes = mergeImportedWords(bigBatch, [], 100000);
  const elapsed = Date.now() - t0;
  assert.equal(bigRes.importedCount, 2000);
  assert.ok(elapsed < 1000, `Expected O(N) import < 1000ms, got ${elapsed}ms`);

  // mergeDailyStats keeps Math.max and drops geminiApiKey
  const mergedStats = mergeDailyStats(
    { '2026-12-20': { added: 10, reviewed: 2, quizzes: 1 } },
    { '2026-12-20': { added: 4, reviewed: 9, quizzes: 0 }, geminiApiKey: { added: 1 } }
  );
  assert.deepEqual(mergedStats, { '2026-12-20': { added: 10, reviewed: 9, quizzes: 1 } });
});

// ---------------------------------------------------------------------------
// 20. Round 4 M-A4: Monotonic dirty clearing timestamps
// ---------------------------------------------------------------------------
test('Round 4 M-A4: monotonic timestamps prevent earlier clear from wiping newer same-ms edit', () => {
  mockStore.clear();
  const uid = 'u-race';
  const ts1 = storage.markWordsDirty(['w1'], uid);
  const ts2 = storage.markWordsDirty(['w1'], uid);
  assert.ok(ts2 > ts1, 'Same-ms mutations must receive strictly increasing timestamps');
  storage.clearDirtyWords(['w1'], uid, ts1);
  assert.equal(storage.getSyncMeta(uid).dirtyWords['w1'], ts2);
  storage.clearDirtyWords(['w1'], uid, ts2);
  assert.equal(storage.getSyncMeta(uid).dirtyWords['w1'], undefined);

  const s1 = storage.markSettingsDirty(uid);
  const s2 = storage.markSettingsDirty(uid);
  assert.ok(s2 > s1);
  storage.clearSettingsDirty(uid, s1);
  assert.equal(storage.getSyncMeta(uid).settingsDirtyAt, s2);
  storage.clearSettingsDirty(uid, s2);
  assert.equal(storage.getSyncMeta(uid).settingsDirtyAt, undefined);
});

// ---------------------------------------------------------------------------
// 21. Round 4 M-B1: breakAnswerPatterns keeps explanationZh letters synced & dedupe indexMap
// ---------------------------------------------------------------------------
test('Round 4 M-B1: explanationZh stays synced after breakAnswerPatterns swaps & pre-filter dedupe indexMap', () => {
  const ascending = postProcessQuizCoachQuestions(
    [
      {
        stemEn: 'They will ______ the contract tomorrow.',
        options: ['ratify', 'abandon', 'ignore', 'cancel'],
        correctIndex: 0,
        explanationZh: '選項 0 為正解，選項 1 語意不符。'
      },
      {
        stemEn: 'Her ______ approach solved the crisis.',
        options: ['fragile', 'pragmatic', 'hostile', 'trivial'],
        correctIndex: 1,
        explanationZh: '選項 0 錯誤，選項 1 最符合語境。'
      },
      {
        stemEn: 'The committee reached a ______ decision.',
        options: ['vague', 'hasty', 'unanimous', 'reckless'],
        correctIndex: 2,
        explanationZh: '選項 0 與 選項 3 不符，選項 2 為正解。'
      }
    ],
    () => 0.99
  );
  assert.equal(ascending.length, 3);
  const q3 = ascending[2];
  assert.equal(q3.correctIndex, 3);
  assert.equal(q3.options[3], 'unanimous');
  assert.equal(q3.options[2], 'reckless');
  assert.ok(q3.explanationZh.includes('選項 A'), `Expected 選項 A, got: ${q3.explanationZh}`);
  assert.ok(q3.explanationZh.includes('選項 C 不符'), `Expected 選項 C 不符, got: ${q3.explanationZh}`);
  assert.ok(q3.explanationZh.includes('選項 D 為正解'), `Expected 選項 D 為正解, got: ${q3.explanationZh}`);

  const dominant = postProcessQuizCoachQuestions(
    [
      { stemEn: 'Please ______ the report.', options: ['submit', 'omit', 'delay', 'refuse'], correctIndex: 0, explanationZh: '' },
      { stemEn: 'We must ______ the risk.', options: ['mitigate', 'worsen', 'ignore', 'provoke'], correctIndex: 0, explanationZh: '' },
      { stemEn: 'They tried to ______ the plan.', options: ['implement', 'discard', 'freeze', 'oppose'], correctIndex: 0, explanationZh: '' }
    ],
    () => 0.99
  );
  assert.equal(dominant.length, 3);
  const d3 = dominant[2];
  assert.equal(d3.correctIndex, 3);
  assert.equal(d3.options[3], 'implement');
  assert.equal(d3.explanationZh, '正確答案為 D. implement。');

  const deduped = postProcessQuizCoachQuestions(
    [
      {
        stemEn: 'Choose ______ for this context.',
        options: ['alpha', 'Alpha', 'beta', 'gamma', 'delta'],
        correctIndex: 2,
        explanationZh: '選項 0 錯誤，選項 2 正確。'
      }
    ],
    () => 0.99
  );
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].correctIndex, 1);
  assert.equal(deduped[0].options[1], 'beta');
  assert.ok(deduped[0].explanationZh.includes('選項 A 錯誤'));
  assert.ok(deduped[0].explanationZh.includes('選項 B 正確'));
});

// ---------------------------------------------------------------------------
// 22. Round 4 M-B2, M-B3, Small 2: unknown status, hallucinated terms, ambiguity heuristic
// ---------------------------------------------------------------------------
test('Round 4 M-B2: resolveWordAllMeaningsStatus rejects unknown/missing status instead of coercing to valid', () => {
  assert.deepEqual(resolveWordAllMeaningsStatus('valid', false), { action: 'use', status: 'valid' });
  assert.deepEqual(resolveWordAllMeaningsStatus('  Inflected ', true), { action: 'use', status: 'inflected' });
  assert.deepEqual(resolveWordAllMeaningsStatus('TYPO', false), { action: 'use', status: 'typo' });
  assert.deepEqual(resolveWordAllMeaningsStatus('invalid', true), { action: 'use', status: 'invalid' });

  for (const bad of ['unknown', 'ambiguous', 'error', '', null, undefined, 123]) {
    const forced = resolveWordAllMeaningsStatus(bad, true);
    assert.equal(forced.action, 'reject_502');
    assert.equal(forced.reason, 'INVALID_AI_STATUS');

    const nonForced = resolveWordAllMeaningsStatus(bad, false);
    assert.equal(nonForced.action, 'fallback');
    assert.equal(nonForced.reason, 'INVALID_AI_STATUS');
  }
});

test('Round 4 M-B3: sanitizeSmartCategorizeGroups drops AI-hallucinated terms and empty groups', () => {
  const validWords = [
    { term: 'Resilient' },
    { term: 'Epiphany' },
    { term: 'Pragmatic' }
  ];
  const groups = sanitizeSmartCategorizeGroups(
    [
      { category: '', terms: ['resilient'], reasonZh: 'empty category must not steal valid term' },
      { category: '心態特質', terms: ['resilient', 'hallucinatedWord', 'PRAGMATIC'], reasonZh: '特質詞彙' },
      { category: '幻覺分類', terms: ['madeUpTerm1', 'madeUpTerm2'], reasonZh: '全幻覺應移除' },
      { category: '重複與新字', terms: ['Resilient', 'epiphany'], reasonZh: '去重並保留原大小寫' }
    ],
    validWords
  );
  assert.deepEqual(groups, [
    { category: '心態特質', terms: ['Resilient', 'Pragmatic'], reasonZh: '特質詞彙' },
    { category: '重複與新字', terms: ['Epiphany'], reasonZh: '去重並保留原大小寫' }
  ]);
  assert.deepEqual(
    sanitizeSmartCategorizeGroups([{ category: '幻想', terms: ['ghost1'], reasonZh: 'fake' }], validWords),
    []
  );
});

test('Round 4 Small 2: normalizeOptionNumberReferences avoids corrupting ambiguous 1-based distractors', () => {
  assert.equal(
    normalizeOptionNumberReferences('選項 2 錯誤，原文未提及此事。', 2, 2),
    '選項 2 錯誤，原文未提及此事。'
  );
  assert.equal(
    normalizeOptionNumberReferences('選項 1 與文意不符。', 1, 3, new Map([[0, 2], [1, 3], [2, 0], [3, 1]])),
    '選項 1 與文意不符。'
  );
  assert.equal(
    normalizeOptionNumberReferences('選項 0 錯誤，選項 2 為正解。', 2, 1, new Map([[0, 3], [1, 0], [2, 1], [3, 2]])),
    '選項 D 錯誤，選項 B 為正解。'
  );
  assert.equal(
    normalizeOptionNumberReferences('Option 1 is wrong; Option 4 is correct.', 3, 0, new Map([[0, 2], [1, 3], [2, 1], [3, 0]])),
    'Option C is wrong; Option A is correct.'
  );
  assert.equal(
    normalizeOptionNumberReferences('選項 0 與 選項 4 皆誤。', 1, 1, new Map([[0, 0], [1, 1], [2, 2], [3, 3]])),
    '選項 0 與 選項 4 皆誤。'
  );
  assert.equal(
    normalizeOptionNumberReferences('選項 10 超出範圍，option 0.5 非選項。', 0, 0),
    '選項 10 超出範圍，option 0.5 非選項。'
  );
});

// ---------------------------------------------------------------------------
// 23. Round 4 M-C2 & Small UI: inert ancestor-sibling diffing & Tab trap from container
// ---------------------------------------------------------------------------
function makeFakeNode(tagName = 'DIV', initialAttrs: Record<string, string> = {}): MinimalDomNode {
  const attrs = new Map<string, string>(Object.entries(initialAttrs));
  return {
    tagName,
    parentElement: null,
    children: [],
    inert: attrs.has('inert'),
    getAttribute: (name) => (attrs.has(name) ? attrs.get(name)! : null),
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: (name) => attrs.delete(name),
    hasAttribute: (name) => attrs.has(name)
  };
}

function appendChild(parent: MinimalDomNode, child: MinimalDomNode) {
  child.parentElement = parent;
  (parent.children as MinimalDomNode[]).push(child);
}

test('Round 4 M-C2 & Small UI: syncInertForElement handles stacked/cross-depth dialogs and resolveTabTrapAction wraps from container', () => {
  const body = makeFakeNode('BODY');
  const script = makeFakeNode('SCRIPT');
  const root = makeFakeNode('DIV');
  const header = makeFakeNode('HEADER');
  const main = makeFakeNode('MAIN');
  const decorative = makeFakeNode('DIV', { 'aria-hidden': 'true' });
  const modal1 = makeFakeNode('DIV');
  const modal2 = makeFakeNode('DIV');
  const confirmModal = makeFakeNode('DIV');

  appendChild(body, root);
  appendChild(body, script);
  appendChild(root, header);
  appendChild(root, main);
  appendChild(root, decorative);
  appendChild(root, confirmModal);
  appendChild(main, modal1);
  appendChild(main, modal2);

  const managed = new Map();

  // Open modal1 inside <main>: header, decorative, confirmModal, modal2 become inert; script untouched
  syncInertForElement(modal1, body, managed);
  assert.equal(header.inert, true);
  assert.equal(header.getAttribute('aria-hidden'), 'true');
  assert.equal(modal2.inert, true);
  assert.equal(modal1.inert, false);
  assert.equal(script.inert, false);

  // Stack modal2 on top of modal1: modal1 becomes inert, modal2 un-inerted
  syncInertForElement(modal2, body, managed);
  assert.equal(modal1.inert, true);
  assert.equal(modal2.inert, false);

  // Open cross-depth confirmModal (sibling of <main>): <main> inerted, inner modal1/modal2 un-inerted
  syncInertForElement(confirmModal, body, managed);
  assert.equal(main.inert, true);
  assert.equal(modal1.inert, false);
  assert.equal(modal2.inert, false);
  assert.equal(confirmModal.inert, false);

  // Close all: everything restored cleanly, pre-existing aria-hidden="true" on decorative preserved!
  syncInertForElement(null, body, managed);
  assert.equal(managed.size, 0);
  assert.equal(main.inert, false);
  assert.equal(header.inert, false);
  assert.equal(header.getAttribute('aria-hidden'), null);
  assert.equal(decorative.getAttribute('aria-hidden'), 'true');

  // resolveTabTrapAction when initial focus lands on container itself
  const c = { id: 'dialog' };
  const f1 = { id: 'close' };
  const f2 = { id: 'save' };
  assert.equal(resolveTabTrapAction({ shiftKey: true, active: c, container: c, focusables: [f1, f2] }), 'focus-last');
  assert.equal(resolveTabTrapAction({ shiftKey: false, active: c, container: c, focusables: [f1, f2] }), 'focus-first');
  assert.equal(resolveTabTrapAction({ shiftKey: false, active: f2, container: c, focusables: [f1, f2] }), 'focus-first');
  assert.equal(resolveTabTrapAction({ shiftKey: true, active: f1, container: c, focusables: [f1, f2] }), 'focus-last');
  assert.equal(resolveTabTrapAction({ shiftKey: false, active: f1, container: c, focusables: [f1, f2] }), 'none');
  assert.equal(resolveTabTrapAction({ shiftKey: false, active: c, container: c, focusables: [] }), 'focus-container');
});

// ---------------------------------------------------------------------------
// Merriam-Webster API helpers & truthful fallback labeling
// ---------------------------------------------------------------------------
test('MW helpers: normalizeApiKeyValue trims whitespace and strips matching quotes', () => {
  assert.equal(normalizeApiKeyValue('  abc-123  '), 'abc-123');
  assert.equal(normalizeApiKeyValue('"abc-123"'), 'abc-123');
  assert.equal(normalizeApiKeyValue("  'abc-123'  "), 'abc-123');
  assert.equal(normalizeApiKeyValue('"abc-123\''), '"abc-123\'');
  assert.equal(normalizeApiKeyValue(''), '');
  assert.equal(normalizeApiKeyValue(undefined), '');
});

test('MW helpers: redactSecretFromText masks exact secrets and key query parameters', () => {
  const secret = '12345678-1234-1234-1234-123456789abc';
  const raw = `GET https://www.dictionaryapi.com/api/v3/references/learners/json/apple?key=${secret}&foo=bar failed with "${secret}"`;
  const redacted = redactSecretFromText(raw, [`"${secret}"`]);
  assert.equal(redacted.includes(secret), false);
  assert.equal(redacted.includes('key=[REDACTED]&foo=bar'), true);
  assert.equal(redacted.includes('"[REDACTED]"'), true);
});

test('MW helpers: classifyMerriamWebsterHttpResponse distinguishes entries, suggestions, not_found, wrong_edition, invalid_key, rate_limited, and upstream_error', () => {
  const entries = classifyMerriamWebsterHttpResponse(200, JSON.stringify([{ meta: { id: 'apple' } }]));
  assert.equal(entries.kind, 'entries');

  const suggestions = classifyMerriamWebsterHttpResponse(200, JSON.stringify(['apple', 'apply', 'bad!@#', 'apt']));
  assert.equal(suggestions.kind, 'suggestions');
  if (suggestions.kind === 'suggestions') {
    assert.deepEqual(suggestions.suggestions, ['apple', 'apply', 'apt']);
  }

  assert.equal(classifyMerriamWebsterHttpResponse(200, '[]').kind, 'not_found');

  const wrongEdition = classifyMerriamWebsterHttpResponse(
    200,
    'Invalid API key. Not subscribed for this reference.'
  );
  assert.equal(wrongEdition.kind, 'wrong_edition');

  assert.equal(classifyMerriamWebsterHttpResponse(200, 'Key is required.').kind, 'invalid_key');
  assert.equal(classifyMerriamWebsterHttpResponse(401, 'Unauthorized').kind, 'invalid_key');
  assert.equal(classifyMerriamWebsterHttpResponse(403, 'Forbidden').kind, 'invalid_key');
  assert.equal(classifyMerriamWebsterHttpResponse(429, 'Too many requests').kind, 'rate_limited');
  assert.equal(classifyMerriamWebsterHttpResponse(500, 'Internal Server Error').kind, 'upstream_error');
  assert.equal(classifyMerriamWebsterHttpResponse(200, '<html>error</html>').kind, 'upstream_error');
});

test('MW helpers: pickPrimaryMwFailureReason prioritizes actionable failures over not_found', () => {
  assert.equal(pickPrimaryMwFailureReason([]), 'upstream_error');
  assert.equal(pickPrimaryMwFailureReason(['not_found', 'invalid_key']), 'invalid_key');
  assert.equal(pickPrimaryMwFailureReason(['not_found', 'wrong_edition']), 'wrong_edition');
  assert.equal(pickPrimaryMwFailureReason(['timeout', 'rate_limited']), 'rate_limited');
  assert.equal(pickPrimaryMwFailureReason(['not_found', 'translation_failed']), 'translation_failed');
  assert.equal(pickPrimaryMwFailureReason(['not_found']), 'not_found');
});

test('MW helpers: buildMerriamWebsterFallbackSourceLabel produces truthful labels for all states', () => {
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', forceAI: true, hasMwKey: true }),
    'Gemini AI 深度解析（手動切換 AI 模式）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: false }),
    'Gemini AI 智能解析'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'not_found' }),
    'Gemini AI 智能解析（韋氏辭典未收錄 · AI 自動備援）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'invalid_key' }),
    'Gemini AI 智能解析（韋氏 API 金鑰無效 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'wrong_edition' }),
    'Gemini AI 智能解析（韋氏 API 金鑰與辭典版本不符 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'rate_limited' }),
    'Gemini AI 智能解析（韋氏 API 配額達上限 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'timeout' }),
    'Gemini AI 智能解析（韋氏 API 連線逾時 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'network_error' }),
    'Gemini AI 智能解析（韋氏 API 連線失敗 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'upstream_error' }),
    'Gemini AI 智能解析（韋氏服務暫時異常 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({ targetSource: 'ai', hasMwKey: true, mwFailureReason: 'translation_failed' }),
    'Gemini AI 智能解析（韋氏釋義中譯失敗 · 已自動降級 AI）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({
      targetSource: 'ai',
      hasMwKey: true,
      mwFailureReason: 'invalid_key',
      inflectedBase: 'run'
    }),
    'Gemini AI 智能解析（韋氏 API 金鑰無效 · 偵測「run」之變形）'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({
      targetSource: 'dictionary',
      hasMwKey: true,
      mwFailureReason: 'wrong_edition'
    }),
    '韋氏 API 金鑰與辭典版本不符 · 雙語辭典備援 (Google Dictionary)'
  );
  assert.equal(
    buildMerriamWebsterFallbackSourceLabel({
      targetSource: 'dictionary',
      hasMwKey: false,
      cambridgeBlocked: true
    }),
    '劍橋官網防爬蟲攔截 (HTTP 403) · 已自動由雙語辭典備援'
  );
});

test('Phase 0 guard: APP_VERSION matches package.json version', () => {
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  assert.equal(APP_VERSION, pkg.version);
});

test('Phase 1 guard: i18n zh/en dictionaries have 100% key parity, non-empty values, and matching interpolation vars', async () => {
  const { ZH_DICT, EN_DICT } = await import('../src/i18n/index.tsx');
  const zhKeys = Object.keys(ZH_DICT).sort();
  const enKeys = Object.keys(EN_DICT).sort();
  assert.deepEqual(enKeys, zhKeys, 'zh and en dictionary keys must match exactly');

  const extractVars = (s: string) => Array.from(s.matchAll(/\{([a-zA-Z0-9_]+)\}/g)).map((m) => m[1]).sort();
  for (const k of zhKeys as Array<keyof typeof ZH_DICT>) {
    assert.ok(ZH_DICT[k].trim().length > 0, `ZH key "${k}" must not be empty`);
    assert.ok(EN_DICT[k].trim().length > 0, `EN key "${k}" must not be empty`);
    assert.deepEqual(
      extractVars(EN_DICT[k]),
      extractVars(ZH_DICT[k]),
      `Interpolation variables mismatch for key "${k}"`
    );
  }
});

test('Phase 1 guard: settings payload and Notion accents comply with firestore.rules whitelist', async () => {
  const { DEFAULT_SETTINGS } = await import('../src/services/storage');
  const { resolveNotionAccent, NOTION_ACCENTS } = await import('../src/utils/accent');
  const {
    sanitizeSettingsForCloud,
    ALLOWED_ACCENT_COLORS,
    ALLOWED_THEME_STYLES,
    ALLOWED_FONT_SIZES,
    ALLOWED_SETTINGS_KEYS
  } = await import('../src/contexts/SettingsContext');

  for (const accent of NOTION_ACCENTS) {
    assert.ok(ALLOWED_ACCENT_COLORS.has(accent.key), `Notion accent "${accent.key}" must be in firestore whitelist`);
  }
  assert.equal(resolveNotionAccent('indigo'), 'indigo');
  assert.equal(resolveNotionAccent('mocha'), 'mocha');
  assert.equal(resolveNotionAccent('emerald'), 'emerald');
  assert.equal(resolveNotionAccent('sunset'), 'indigo');
  assert.equal(resolveNotionAccent('rose'), 'indigo');

  const cloudPayload = sanitizeSettingsForCloud({
    ...DEFAULT_SETTINGS,
    geminiApiKey: 'AIzaSECRET_SHOULD_STRIP',
    merriamWebsterApiKey: 'mw-secret-strip',
    accentColor: 'blue' as any,
    themeStyle: 'notion' as any,
    fontSize: 'huge' as any
  });

  assert.equal('geminiApiKey' in cloudPayload, false);
  assert.equal('merriamWebsterApiKey' in cloudPayload, false);
  for (const k of Object.keys(cloudPayload)) {
    assert.ok(ALLOWED_SETTINGS_KEYS.has(k), `Unexpected cloud settings key: ${k}`);
  }
  assert.ok(ALLOWED_ACCENT_COLORS.has(cloudPayload.accentColor));
  assert.ok(ALLOWED_THEME_STYLES.has(cloudPayload.themeStyle));
  assert.ok(ALLOWED_FONT_SIZES.has(cloudPayload.fontSize));
});

test('Phase 1 guard: static hygiene check (invalid CSS classes & pending i18n allowlist)', () => {
  const PENDING_CLEANUP_FILES = new Set<string>([]);

  const BAD_PATTERNS = ['py-0.2', 'custom-scrollbar', 'scrollbar-none', 'drop-indicator-pulse', 'hover:${'];
  const srcDir = path.resolve(process.cwd(), 'src');

  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  for (const file of walk(srcDir)) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    if (PENDING_CLEANUP_FILES.has(rel)) continue;
    const content = fs.readFileSync(file, 'utf8');
    for (const pat of BAD_PATTERNS) {
      assert.equal(content.includes(pat), false, `Found forbidden class/pattern "${pat}" in ${rel}`);
    }
  }
});

test('Phase 2: categoryHelpers deterministic root color, MRU sort, and empty new-account categories', async () => {
  const { getCategoryColor, buildCategoryMetas, parseTvDraftLines } = await import('../src/utils/categoryHelpers');
  const { DEFAULT_SETTINGS, getAllWordCategories, DEFAULT_CATEGORIES } = await import('../src/services/storage');

  // Same root shares same deterministic Notion tag color
  assert.deepEqual(getCategoryColor('The Bear/S1'), getCategoryColor('The Bear/S2'));
  assert.deepEqual(getCategoryColor('The Bear/S1'), getCategoryColor('the bear / E03'));

  // New accounts default to empty categories, while undefined falls back to legacy DEFAULT_CATEGORIES
  assert.deepEqual(DEFAULT_SETTINGS.customCategories, []);
  assert.deepEqual(getAllWordCategories([], { ...DEFAULT_SETTINGS, customCategories: [] }), []);
  assert.deepEqual(
    getAllWordCategories([], { ...DEFAULT_SETTINGS, customCategories: undefined }),
    DEFAULT_CATEGORIES
  );

  // MRU sorting puts most recently added word category first
  const words: any[] = [
    { id: '1', term: 'alpha', pos: 'n.', def: '甲', category: 'Old Show', level: 0, interval: 1, easeFactor: 2.5, timestamp: 1000, lastReview: 0, nextReview: 0 },
    { id: '2', term: 'beta', pos: 'n.', def: '乙', category: 'The Bear/S1', level: 0, interval: 1, easeFactor: 2.5, timestamp: 5000, lastReview: 0, nextReview: 0 }
  ];
  const { metas } = buildCategoryMetas(['Old Show', 'The Bear/S1', 'Brand New'], words, 10000);
  assert.equal(metas[0].name, 'The Bear/S1');
  assert.equal(metas[1].name, 'Old Show');
  assert.equal(metas[2].name, 'Brand New');
  assert.equal(metas[2].count, 0);

  // Relaxed TV draft parser handles slang, digits, punctuation, and dash notes
  const parsed = parseTvDraftLines(`
    - call it a day
    cut someone some slack - go easy on them
    what's up?
    24/7 all day
    純中文備註忽略
    CALL IT A DAY
  `);
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].term, 'call it a day');
  assert.equal(parsed[1].term, 'cut someone some slack');
  assert.equal(parsed[1].note, 'go easy on them');
  assert.equal(parsed[2].term, "what's up?");
  assert.equal(parsed[3].term, '24/7 all day');
});

test('Phase 2: safe merge transfers words BEFORE deleting source & user-scoped draft clears on logout', async () => {
  const {
    executeSafeCategoryMerge,
    saveLastCategory,
    loadLastCategory,
    saveBatchDraft,
    loadBatchDraft,
    clearUserUiEphemeral
  } = await import('../src/utils/categoryHelpers');

  const ops: string[] = [];
  await executeSafeCategoryMerge({
    sourceCategory: 'Bear S1E1',
    targetCategory: 'The Bear/S1',
    words: [
      { id: '1', term: 'yes chef', pos: 'phr.', def: '收到主廚', category: 'Bear S1E1', level: 0, interval: 1, easeFactor: 2.5, timestamp: 1, lastReview: 0, nextReview: 0 },
      { id: '2', term: 'behind', pos: 'adv.', def: '借過', category: 'Bear S1E1', level: 0, interval: 1, easeFactor: 2.5, timestamp: 2, lastReview: 0, nextReview: 0 }
    ],
    onBatchUpdateTermsCategory: (terms, target) => {
      ops.push(`move:${terms.length}->${target}`);
    },
    onDeleteCategory: (name, opts) => {
      ops.push(`delete:${name}:silent=${Boolean(opts?.silent)}`);
    }
  });
  assert.deepEqual(ops, ['move:2->The Bear/S1', 'delete:Bear S1E1:silent=true']);

  saveLastCategory('The Bear/S1', 'uid-A');
  saveBatchDraft('nail it\ncall it', 'uid-A');
  assert.equal(loadLastCategory('uid-A'), 'The Bear/S1');
  assert.equal(loadLastCategory('uid-B'), '未分類');
  assert.equal(loadBatchDraft('uid-B'), '');
  clearUserUiEphemeral('uid-A');
  assert.equal(loadLastCategory('uid-A'), '未分類');
  assert.equal(loadBatchDraft('uid-A'), '');
});

test('Phase 3 (I2): structured quiz options live-project zh <-> en without reshuffling', async () => {
  const { buildStructuredQuizOptions, projectStructuredOptions } = await import('../src/utils/studyOptions');
  const sampleWords: any[] = [
    { id: 'w1', term: 'nail it', pos: 'phr.', def: '表現超棒', defEn: 'to do something brilliantly', level: 0, interval: 1, easeFactor: 2.5, timestamp: 1, lastReview: 0, nextReview: 0 },
    { id: 'w2', term: 'fluke', pos: 'n.', def: '僥倖', defEn: 'an unlikely stroke of luck', level: 0, interval: 1, easeFactor: 2.5, timestamp: 2, lastReview: 0, nextReview: 0 },
    { id: 'w3', term: 'bail', pos: 'v.', def: '中途閃人', defEn: 'to leave abruptly', level: 0, interval: 1, easeFactor: 2.5, timestamp: 3, lastReview: 0, nextReview: 0 },
    { id: 'w4', term: 'legit', pos: 'adj.', def: '正宗可靠的', defEn: 'genuine and reliable', level: 0, interval: 1, easeFactor: 2.5, timestamp: 4, lastReview: 0, nextReview: 0 }
  ];
  const byId = new Map(sampleWords.map((w) => [w.id, w]));
  const built = buildStructuredQuizOptions(sampleWords[0], sampleWords);
  assert.equal(built.refs.length, 4);
  const zhOpts = projectStructuredOptions(built.refs, byId, 'zh');
  const enOpts = projectStructuredOptions(built.refs, byId, 'en');
  assert.equal(zhOpts[built.correctOptionIndex], '表現超棒');
  assert.equal(enOpts[built.correctOptionIndex], 'to do something brilliantly');
  assert.notEqual(zhOpts.join('|'), enOpts.join('|'));
});

test('Phase 4 (I3): formatDictSourceText honestly separates EN dictionary vs ZH translation source', async () => {
  const { formatDictSourceText } = await import('../src/components/ui/DictSourceBadge');

  const mwAiZh = formatDictSourceText({
    source: 'merriam-webster',
    dictionaryEdition: 'learners',
    translationProvider: 'ai'
  }, 'zh');
  assert.ok(mwAiZh.enLabel.includes('韋氏學習者辭典'));
  assert.ok(mwAiZh.zhLabel.includes('AI 輔助翻譯'));

  const mwMtEn = formatDictSourceText({
    source: 'merriam-webster',
    dictionaryEdition: 'collegiate',
    translationProvider: 'mt'
  }, 'en');
  assert.ok(mwMtEn.enLabel.includes('Collegiate'));
  assert.ok(mwMtEn.zhLabel.includes('Machine-translated'));

  const aiOnly = formatDictSourceText({ source: 'ai', inflectedBase: 'run' }, 'en');
  assert.equal(aiOnly.tone, 'ai');
  assert.ok(aiOnly.zhLabel.includes('run'));
});

test('Phase 5 regression: getWordSecondaryDef does not duplicate ZH when defEn is empty', async () => {
  const { getWordDisplayDef, getWordSecondaryDef } = await import('../src/utils/wordLang');
  const zhOnly = { def: '正宗的', defEn: '' };
  assert.equal(getWordDisplayDef(zhOnly, 'en'), '正宗的');
  assert.equal(getWordSecondaryDef(zhOnly, 'en'), undefined);
  assert.equal(getWordSecondaryDef(zhOnly, 'zh'), undefined);

  const bilingual = { def: '正宗的', defEn: 'genuine and reliable' };
  assert.equal(getWordDisplayDef(bilingual, 'en'), 'genuine and reliable');
  assert.equal(getWordSecondaryDef(bilingual, 'en'), '正宗的');
  assert.equal(getWordDisplayDef(bilingual, 'zh'), '正宗的');
  assert.equal(getWordSecondaryDef(bilingual, 'zh'), 'genuine and reliable');
});

test('Warm Paper guard: zero legacy cool/violet styles, dark-contrast traps, or inline CJK toasts', async () => {
  const { resolveWarmAccent, WARM_ACCENTS } = await import('../src/utils/accent');
  const { ALLOWED_ACCENT_COLORS } = await import('../src/contexts/SettingsContext');

  // Guard C: WARM_ACCENTS keys remain strictly inside firestore.rules whitelist
  for (const accent of WARM_ACCENTS) {
    assert.ok(ALLOWED_ACCENT_COLORS.has(accent.key), `Warm accent "${accent.key}" must be in firestore whitelist`);
  }
  assert.equal(resolveWarmAccent('indigo'), 'indigo');
  assert.equal(resolveWarmAccent('emerald'), 'emerald');
  assert.equal(resolveWarmAccent('mocha'), 'mocha');
  assert.equal(resolveWarmAccent('ocean'), 'indigo');
  assert.equal(resolveWarmAccent('sunset'), 'indigo');
  assert.equal(resolveWarmAccent('cyber'), 'indigo');
  assert.equal(resolveWarmAccent('rose'), 'indigo');

  // Guard A & B: Scan src/**/*.{ts,tsx,css} excluding deferred homeConfig.ts
  const srcDir = path.resolve(process.cwd(), 'src');
  const walkAll = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkAll(full));
      else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  const FORBIDDEN_SUBSTRINGS = [
    'indigo-',
    'violet-',
    'purple-',
    'bg-slate-',
    'dark:bg-slate-',
    'rounded-3xl',
    'backdrop-blur',
    '#2383e2',
    '#191919',
    '#529cca'
  ];

  const CONTRAST_TRAP_PATTERNS = [
    /bg-accent\b[^"'`\n]*\btext-white\b/,
    /bg-danger\b[^"'`\n]*\btext-white\b/,
    /bg-success(?:-solid)?\b[^"'`\n]*\btext-white\b/
  ];

  for (const file of walkAll(srcDir)) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    if (rel === 'src/utils/homeConfig.ts') continue;
    const content = fs.readFileSync(file, 'utf8');
    const lower = content.toLowerCase();
    for (const pat of FORBIDDEN_SUBSTRINGS) {
      assert.equal(lower.includes(pat.toLowerCase()), false, `Found forbidden legacy style "${pat}" in ${rel}`);
    }
    for (const re of CONTRAST_TRAP_PATTERNS) {
      assert.equal(re.test(content), false, `Found dark-mode contrast trap ${re} in ${rel}`);
    }
  }

  // Guard B (CSS): danger hover must use --vm-danger-contrast and disabled primary must stay opaque neutral
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  const dangerHoverMatch = css.match(/\.vm-btn-danger:hover:not\(:disabled\)\s*\{([^}]*)\}/);
  assert.ok(dangerHoverMatch, 'Missing .vm-btn-danger:hover:not(:disabled) rule');
  assert.ok(dangerHoverMatch[1].includes('var(--vm-danger-contrast)'));
  assert.equal(dangerHoverMatch[1].includes('#ffffff'), false);

  const disabledPrimaryMatch = css.match(/\.vm-btn-primary:disabled\s*\{([^}]*)\}/);
  assert.ok(disabledPrimaryMatch, 'Missing .vm-btn-primary:disabled rule');
  assert.ok(disabledPrimaryMatch[1].includes('opacity: 1'));
  assert.equal(disabledPrimaryMatch[1].includes('opacity: 0.48'), false);

  // Guard D: App.tsx showToast( / setLoginError( lines must have zero inline CJK characters
  const appLines = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8').split(/\r?\n/);
  appLines.forEach((line, idx) => {
    if (line.includes('showToast(') || line.includes('setLoginError(')) {
      assert.equal(
        /[\u4e00-\u9fa5]/.test(line),
        false,
        `Found inline CJK in showToast/setLoginError at src/App.tsx:${idx + 1}: ${line.trim()}`
      );
    }
  });
});

test('Phase 1 (U1/E1): articleDeletion tombstones, remote delete, and safe restore', async () => {
  mockStore.clear();
  const {
    DEFAULT_ARTICLE_IDS,
    addDeletedDefaultArticleId,
    loadDeletedDefaultArticleIds,
    clearDeletedDefaultArticleIds,
    filterDeletedDefaultArticles,
    buildRestoredArticles,
    countMissingDefaultArticles,
    mergeArticleRecords
  } = await import('../src/utils/articleDeletion');
  const { DEFAULT_ARTICLES } = await import('../src/utils/defaultArticles');

  const sampleId = DEFAULT_ARTICLES[0].id;
  assert.ok(DEFAULT_ARTICLE_IDS.has(sampleId));

  // Tombstone persistence scoped per UID
  addDeletedDefaultArticleId(sampleId, 'u-art-1');
  assert.ok(loadDeletedDefaultArticleIds('u-art-1').has(sampleId));
  assert.equal(loadDeletedDefaultArticleIds('u-art-2').has(sampleId), false);

  // Filter removes deleted default locally
  const filtered = filterDeletedDefaultArticles(DEFAULT_ARTICLES, loadDeletedDefaultArticleIds('u-art-1'));
  assert.equal(filtered.length, DEFAULT_ARTICLES.length - 1);
  assert.equal(countMissingDefaultArticles(filtered), 1);

  // Merge skips local tombstone and queues cloud deletion if still present in cloud
  const mergeWithTombstone = mergeArticleRecords(
    [DEFAULT_ARTICLES[0], DEFAULT_ARTICLES[1]],
    [DEFAULT_ARTICLES[0], DEFAULT_ARTICLES[1]],
    10000,
    { deletedDefaultIds: loadDeletedDefaultArticleIds('u-art-1'), cloudHasSynced: true }
  );
  assert.deepEqual(mergeWithTombstone.cloudIdsToDelete, [sampleId]);
  assert.equal(mergeWithTombstone.merged.some((a) => a.id === sampleId), false);

  // Merge does not resurrect default article deleted on another device (no local tombstone)
  const mergeRemoteDeleted = mergeArticleRecords(
    [DEFAULT_ARTICLES[1]],
    [DEFAULT_ARTICLES[0], DEFAULT_ARTICLES[1]],
    20000,
    { cloudHasSynced: true }
  );
  assert.equal(mergeRemoteDeleted.merged.some((a) => a.id === sampleId), false);

  // Restore preserves existing custom & modified default articles
  const customArt: Article = {
    ...DEFAULT_ARTICLES[0],
    id: 'custom-1700000000001',
    title: 'My Custom Article',
    isCustom: true
  };
  const modifiedDefault: Article = {
    ...DEFAULT_ARTICLES[1],
    savedWordTerms: ['paradigm'],
    isRead: true
  };
  clearDeletedDefaultArticleIds('u-art-1');
  const { restored, restoredCount } = buildRestoredArticles([customArt, modifiedDefault]);
  assert.equal(restoredCount, DEFAULT_ARTICLES.length - 1);
  assert.ok(restored.some((a) => a.id === customArt.id));
  assert.equal(restored.find((a) => a.id === DEFAULT_ARTICLES[1].id)?.isRead, true);
  assert.deepEqual(restored.find((a) => a.id === DEFAULT_ARTICLES[1].id)?.savedWordTerms, ['paradigm']);
});

test('Phase 1 (U3/A1): progressStats handles 0 words without NaN and computes trends/rankings', async () => {
  const { computeProgressOverview, getActivityTrend } = await import('../src/utils/progressStats');
  const { getLocalDateString } = await import('../src/services/storage');

  const now = new Date(2026, 11, 30, 12, 0, 0);
  const empty = computeProgressOverview([], [], {}, [], now);
  assert.equal(empty.totalUnique, 0);
  assert.equal(empty.masteryRate, 0);
  assert.equal(empty.currentStreak, 0);
  assert.equal(empty.longestStreak, 0);
  assert.equal(Number.isNaN(empty.masteryRate), false);
  assert.equal(getActivityTrend({}, 14, now).length, 14);
  assert.equal(getActivityTrend({}, 30, now).length, 30);

  const today = getLocalDateString(now);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const yesterday = getLocalDateString(y);

  const stats: DailyStats = {
    [today]: { added: 2, reviewed: 5, quizzes: 1 },
    [yesterday]: { added: 1, reviewed: 3, quizzes: 0 }
  };
  const words: Word[] = [
    makeWord({ id: 'p1', term: 'alpha', level: 3, category: 'Show A', nextReview: now.getTime() + 5 * 86400000 }),
    makeWord({ id: 'p2', term: 'beta', level: 0, category: 'Show B', nextReview: now.getTime() - 1000 }),
    makeWord({ id: 'p3', term: 'gamma', level: 2, category: 'Show A', nextReview: now.getTime() + 2 * 86400000 })
  ];
  const overview = computeProgressOverview(words, [], stats, ['Show A', 'Show B'], now);
  assert.equal(overview.totalUnique, 3);
  assert.equal(overview.masteredCount, 1);
  assert.equal(overview.masteryRate, 33);
  assert.equal(overview.currentStreak, 2);
  assert.equal(overview.longestStreak, 2);
  assert.equal(overview.dueToday, 1);
  assert.equal(overview.dueNext7Days, 2);
  // Weakest category first: Show B (0%) before Show A (100%)
  assert.equal(overview.categoryRankings[0].name, 'Show B');
  assert.equal(overview.categoryRankings[1].name, 'Show A');
});

test('Phase 3 (U5): dailyTheme is deterministic within a day and rotates across dates', async () => {
  const {
    DAILY_DOODLE_IDS,
    DAILY_HANDWRITTEN_NOTES,
    DAILY_NOTEBOOK_QUOTES,
    WASHI_ROTATE_CLASSES,
    WASHI_VARIANTS,
    getDailyHomeTheme,
    hashDateString
  } = await import('../src/utils/dailyTheme');

  assert.equal(DAILY_NOTEBOOK_QUOTES.length >= 14, true);
  assert.equal(DAILY_HANDWRITTEN_NOTES.length >= 14, true);
  assert.equal(DAILY_DOODLE_IDS.length >= 6, true);
  assert.equal(WASHI_VARIANTS.length, 4);

  // Determinism for same day
  const a1 = getDailyHomeTheme('2026-12-30');
  const a2 = getDailyHomeTheme('2026-12-30');
  assert.deepEqual(a1, a2);
  assert.equal(hashDateString('2026-12-30'), hashDateString('2026-12-30'));

  // Bounds and multi-day rotation variety
  const seenQuotes = new Set<number>();
  const seenDoodles = new Set<string>();
  const seenTapes = new Set<string>();
  for (let day = 1; day <= 21; day++) {
    const ds = `2026-12-${String(day).padStart(2, '0')}`;
    const th = getDailyHomeTheme(ds);
    assert.ok(th.quoteIndex >= 0 && th.quoteIndex < DAILY_NOTEBOOK_QUOTES.length);
    assert.ok(th.noteIndex >= 0 && th.noteIndex < DAILY_HANDWRITTEN_NOTES.length);
    assert.ok(DAILY_DOODLE_IDS.includes(th.doodleId));
    assert.ok(WASHI_VARIANTS.includes(th.washiVariant));
    assert.ok(WASHI_ROTATE_CLASSES.includes(th.washiRotateClass));
    seenQuotes.add(th.quoteIndex);
    seenDoodles.add(th.doodleId);
    seenTapes.add(th.washiVariant);
  }
  assert.ok(seenQuotes.size >= 5, 'Expected quote rotation variety across 21 days');
  assert.ok(seenDoodles.size >= 4, 'Expected doodle rotation variety across 21 days');
  assert.ok(seenTapes.size >= 3, 'Expected washi tape color variety across 21 days');
});

test('getDailyPageDecor is deterministic, avoids duplicate tape colors, and rotates across days and pages', async () => {
  const {
    DAILY_DOODLE_IDS,
    WASHI_ROTATE_CLASSES,
    WASHI_VARIANTS,
    getDailyPageDecor
  } = await import('../src/utils/dailyTheme');

  const d1 = getDailyPageDecor('2026-12-30', 'study');
  const d2 = getDailyPageDecor('2026-12-30', 'study');
  assert.deepEqual(d1, d2);
  assert.notEqual(d1.washiVariant, d1.altWashiVariant);
  assert.notEqual(d1.washiRotateClass, d1.altWashiRotateClass);

  const seenTapes = new Set<string>();
  const seenDoodles = new Set<string>();
  for (let day = 1; day <= 21; day++) {
    const ds = `2026-12-${String(day).padStart(2, '0')}`;
    const p = getDailyPageDecor(ds, 'reader');
    assert.ok(WASHI_VARIANTS.includes(p.washiVariant));
    assert.ok(WASHI_VARIANTS.includes(p.altWashiVariant));
    assert.notEqual(p.washiVariant, p.altWashiVariant);
    assert.ok(WASHI_ROTATE_CLASSES.includes(p.washiRotateClass));
    assert.ok(WASHI_ROTATE_CLASSES.includes(p.altWashiRotateClass));
    assert.notEqual(p.washiRotateClass, p.altWashiRotateClass);
    assert.ok(DAILY_DOODLE_IDS.includes(p.doodleId));
    seenTapes.add(p.washiVariant);
    seenDoodles.add(p.doodleId);
  }
  assert.ok(seenTapes.size >= 3, 'Expected page washi color variety across 21 days');
  assert.ok(seenDoodles.size >= 4, 'Expected page doodle variety across 21 days');

  const pageKeys = ['study', 'reader', 'wordlist', 'ai', 'settings', 'addWord', 'progress'];
  const distinctSignatures = new Set(
    pageKeys.map((k) => {
      const dec = getDailyPageDecor('2026-12-30', k);
      return `${dec.washiVariant}|${dec.altWashiVariant}|${dec.doodleId}|${dec.washiRotateClass}`;
    })
  );
  assert.ok(distinctSignatures.size >= 4, 'Expected variation across distinct pageKeys');
});

test('floatingPosition: computes edge-aware flip and viewport clamping for menus and selection tooltips', async () => {
  const { computeFloatingMenuPosition, computeSelectionTooltipPosition } = await import(
    '../src/utils/floatingPosition'
  );

  // Menu opens below when ample space exists
  const below = computeFloatingMenuPosition({
    anchor: { left: 20, right: 140, top: 100, bottom: 140, width: 120, height: 40 },
    viewportWidth: 390,
    viewportHeight: 844,
    menuWidth: 256,
    bottomSafeInset: 72
  });
  assert.equal(below.placement, 'bottom');
  assert.equal(below.flipUp, false);
  assert.equal(below.left, 20);
  assert.equal(below.top, 146);

  // Menu flips upward near mobile bottom nav safe inset and clamps right edge
  const above = computeFloatingMenuPosition({
    anchor: { left: 300, right: 380, top: 690, bottom: 730, width: 80, height: 40 },
    viewportWidth: 390,
    viewportHeight: 844,
    menuWidth: 256,
    padding: 12,
    bottomSafeInset: 72,
    minSpaceBeforeFlip: 210
  });
  assert.equal(above.placement, 'top');
  assert.equal(above.flipUp, true);
  assert.equal(above.left, 390 - 256 - 12);
  assert.equal(above.top, 684);

  // Selection tooltip defaults above text when there is enough top room
  const tipTop = computeSelectionTooltipPosition({
    selectionRect: { left: 300, right: 380, top: 220, bottom: 244, width: 80, height: 24 },
    viewportWidth: 1440,
    viewportHeight: 900,
    tooltipWidth: 280,
    tooltipHeight: 40
  });
  assert.equal(tipTop.placement, 'top');
  assert.equal(tipTop.top, 170);
  assert.equal(tipTop.left, 200);

  // Selection tooltip flips below when near top edge so it never covers highlighted text
  const tipBottom = computeSelectionTooltipPosition({
    selectionRect: { left: 10, right: 90, top: 24, bottom: 48, width: 80, height: 24 },
    viewportWidth: 390,
    viewportHeight: 844,
    tooltipWidth: 320,
    tooltipHeight: 40,
    padding: 10
  });
  assert.equal(tipBottom.placement, 'bottom');
  assert.equal(tipBottom.top, 58);
  assert.equal(tipBottom.left, 10);

  // Wide tooltip clamps right edge inside viewport
  const tipClampRight = computeSelectionTooltipPosition({
    selectionRect: { left: 1320, right: 1410, top: 300, bottom: 324, width: 90, height: 24 },
    viewportWidth: 1440,
    viewportHeight: 900,
    tooltipWidth: 340,
    tooltipHeight: 40,
    padding: 10
  });
  assert.equal(tipClampRight.placement, 'top');
  assert.equal(tipClampRight.left, 1440 - 340 - 10);
});
