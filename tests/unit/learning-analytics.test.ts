import { describe, expect, it } from 'vitest';
import {
  LEARNING_EXPORT_FORMAT,
  LEARNING_STORAGE_KEY,
  LearningAnalyticsError,
  LearningAnalyticsStore,
  LearningExportSchema,
  LearningStateSchema,
  inspectLearningPayload,
  nextVocabularyReviewIntervalDays,
  recommendNextActivity,
  summarizeLearning,
  validAttempts,
  type AdaptiveActivity,
  type Attempt,
  type AttemptInput,
  type LearningStorageLike,
} from '@lexion/learning-analytics';

const NOW = '2026-03-10T10:00:00.000Z';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  const storage: LearningStorageLike = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  return { data, storage };
}

function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: 'attempt-1',
    sessionId: 'session-1',
    activityId: 'activity-1',
    exerciseType: 'grammar-correction',
    topic: 'agreement',
    correctness: false,
    errorCategory: 'agreement',
    timestamp: NOW,
    durationMs: 1_000,
    hintsUsed: 0,
    ...overrides,
  };
}

const ACTIVITIES: AdaptiveActivity[] = [
  {
    id: 'g-agree-1',
    title: 'Subject agreement',
    topic: 'agreement',
    skill: 'grammar',
    kind: 'grammar',
    difficulty: 'foundation',
  },
  {
    id: 'g-agree-2',
    title: 'Agreement stretch',
    topic: 'agreement',
    skill: 'grammar',
    kind: 'grammar',
    difficulty: 'intermediate',
  },
  {
    id: 'v-context-1',
    title: 'Vocabulary in context',
    topic: 'vocabulary',
    skill: 'vocabulary',
    kind: 'vocabulary',
    difficulty: 'foundation',
  },
  {
    id: 'r-main-1',
    title: 'Main idea',
    topic: 'reading',
    skill: 'comprehension',
    kind: 'reading',
    difficulty: 'intermediate',
  },
  {
    id: 'l-notes-1',
    title: 'Listening for details',
    topic: 'listening',
    skill: 'listening',
    kind: 'listening',
    difficulty: 'foundation',
  },
];

describe('learning analytics storage contract (M07)', () => {
  it('tracks sessions, attempts, correctness, error categories, topic performance and vocabulary review history', () => {
    let now = new Date('2026-03-10T09:00:00.000Z');
    let id = 0;
    const { storage, data } = memoryStorage();
    const store = new LearningAnalyticsStore({
      storage,
      now: () => now,
      idFactory: () => `id${(id += 1)}`,
    });
    expect(store.init().status).toBe('default');
    const session = store.startSession('studio');
    expect(store.getSnapshot().sessions).toHaveLength(1);
    // Starting a second session while one is open reuses it.
    expect(store.startSession('adaptive').id).toBe(session.id);

    const first = store.recordAttempt({
      activityId: 'g-agree-1',
      exerciseType: 'grammar-correction',
      topic: 'agreement',
      correctness: false,
      errorCategory: 'agreement',
      durationMs: 2_500,
      hintsUsed: 1,
      timestamp: '2026-03-10T09:05:00.000Z',
    });
    expect(first.stored).toBe(true);
    expect(first.duplicate).toBe(false);
    now = new Date('2026-03-10T09:10:00.000Z');
    store.recordAttempt({
      activityId: 'g-agree-2',
      exerciseType: 'grammar-correction',
      topic: 'agreement',
      correctness: true,
      errorCategory: 'none',
      timestamp: '2026-03-10T09:10:00.000Z',
    });
    store.recordAttempt({
      activityId: 'v-context-1',
      exerciseType: 'vocabulary',
      topic: 'vocabulary',
      correctness: false,
      errorCategory: 'vocabulary',
      timestamp: '2026-03-10T09:12:00.000Z',
    });
    store.recordVocabularyReview({
      word: 'Meticulous',
      outcome: 'again',
      reviewedAt: '2026-03-10T09:13:00.000Z',
      context: 'A meticulous editor checks every comma.',
    });
    store.recordVocabularyReview({
      word: 'meticulous',
      outcome: 'known',
      reviewedAt: '2026-03-10T09:14:00.000Z',
    });
    store.endSession(session.id, '2026-03-10T09:15:00.000Z');
    expect(store.getSnapshot().sessions[0]?.endedAt).toBe('2026-03-10T09:15:00.000Z');
    // New session after ending.
    expect(store.startSession('core', '2026-03-10T09:20:00.000Z').id).not.toBe(session.id);

    const state = store.getSnapshot();
    expect(LearningStateSchema.safeParse(state).success).toBe(true);
    expect(state.meta.recoveryCount).toBe(0);
    const summary = summarizeLearning(state);
    expect(summary).toMatchObject({
      totalAttempts: 3,
      correctAttempts: 1,
      accuracy: 0.333,
      validTimestamps: 3,
      ignoredInvalidTimestamps: 0,
      duplicateAttemptIds: 0,
      vocabularyReviews: 2,
    });
    const agreement = summary.topics.find((topic) => topic.topic === 'agreement');
    expect(agreement).toMatchObject({ attempts: 2, correct: 1, accuracy: 0.5 });
    expect(agreement?.errorCategories.agreement).toBe(1);
    expect(agreement?.errorCategories.none).toBe(1);
    expect(agreement?.lastPracticedAt).toBe('2026-03-10T09:10:00.000Z');
    expect(agreement?.recentResults).toEqual([false, true]);
    const vocab = summary.vocabularyByWord.meticulous;
    expect(vocab).toMatchObject({
      reviews: 2,
      lastOutcome: 'known',
      lastReviewedAt: '2026-03-10T09:14:00.000Z',
    });
    expect(vocab?.outcomes).toEqual({ again: 1, known: 1 });
    expect(nextVocabularyReviewIntervalDays('again')).toBe(0);
    expect(nextVocabularyReviewIntervalDays('review')).toBe(1);
    expect(nextVocabularyReviewIntervalDays('known')).toBe(3);
    expect(data.get(LEARNING_STORAGE_KEY)).toContain('"schemaVersion":1');
    expect(store.getUsage()).toMatchObject({ attempts: 3, vocabularyReviews: 2, sessions: 2 });
    expect(store.getUsage().bytes).toBeGreaterThan(100);
  });

  it('rejects invalid timestamps and invalid inputs instead of storing corrupt records', () => {
    const { storage, data } = memoryStorage();
    const store = new LearningAnalyticsStore({ storage, now: () => new Date(NOW) });
    store.init();
    expect(() =>
      store.recordAttempt({
        activityId: 'a',
        exerciseType: 'x',
        topic: 't',
        correctness: true,
        timestamp: 'not-a-date',
      }),
    ).toThrowError(LearningAnalyticsError);
    expect(() =>
      store.recordAttempt({
        activityId: 'a',
        exerciseType: 'x',
        topic: 't',
        correctness: true,
        timestamp: '1999-01-01T00:00:00.000Z',
      }),
    ).toThrowError(/timestamp/i);
    expect(() => store.recordAttempt({ ...({} as AttemptInput) })).toThrowError(
      LearningAnalyticsError,
    );
    expect(() =>
      store.recordAttempt({
        activityId: '',
        exerciseType: 'x',
        topic: 't',
        correctness: true,
        timestamp: NOW,
      }),
    ).toThrowError(LearningAnalyticsError);
    expect(() => store.recordVocabularyReview({ word: '   ', outcome: 'known' })).toThrowError(
      /word/i,
    );
    expect(() => store.startSession('studio', 'bad-date')).toThrowError(/timestamp/i);
    expect(() => store.endSession('session-1', 'bad-date')).toThrowError(/timestamp/i);
    expect(store.getSnapshot().attempts).toHaveLength(0);
    expect(data.get(LEARNING_STORAGE_KEY) ?? '').not.toContain('"attempts":[{');
  });

  it('de-duplicates repeated attempt IDs and vocabulary review IDs', () => {
    const { storage } = memoryStorage();
    const store = new LearningAnalyticsStore({ storage, now: () => new Date(NOW) });
    store.init();
    const input: AttemptInput = {
      id: 'dup-1',
      activityId: 'a',
      exerciseType: 'x',
      topic: 't',
      correctness: true,
      timestamp: NOW,
    };
    const first = store.recordAttempt(input);
    const second = store.recordAttempt({ ...input, correctness: false });
    expect(first.stored).toBe(true);
    expect(second).toMatchObject({ stored: false, duplicate: true });
    expect(second.item.correctness).toBe(true);
    expect(store.getSnapshot().attempts).toHaveLength(1);
    const review = {
      id: 'review-1',
      word: 'concise',
      outcome: 'review' as const,
      reviewedAt: NOW,
    };
    expect(store.recordVocabularyReview(review).stored).toBe(true);
    expect(store.recordVocabularyReview({ ...review, outcome: 'known' })).toMatchObject({
      stored: false,
      duplicate: true,
    });
    expect(store.getSnapshot().vocabularyReviews).toHaveLength(1);
  });

  it('enforces attempt, review, session and byte storage limits predictably', () => {
    const { storage, data } = memoryStorage();
    const store = new LearningAnalyticsStore({
      storage,
      now: () => new Date(NOW),
      maxAttempts: 3,
      maxVocabularyReviews: 2,
      maxSessions: 2,
      maxStorageBytes: 100_000,
      idFactory: (() => {
        let n = 0;
        return () => `s${(n += 1)}`;
      })(),
    });
    store.init();
    for (let index = 0; index < 5; index += 1) {
      store.recordAttempt({
        id: `attempt-${index}`,
        activityId: 'a',
        exerciseType: 'x',
        topic: 't',
        correctness: index % 2 === 0,
        timestamp: NOW,
      });
    }
    const state = store.getSnapshot();
    expect(state.attempts.map((item) => item.id)).toEqual(['attempt-2', 'attempt-3', 'attempt-4']);
    expect(state.meta.trimmedAttempts).toBe(2);
    for (let index = 0; index < 3; index += 1) {
      store.recordVocabularyReview({
        id: `review-${index}`,
        word: `word${index}`,
        outcome: 'known',
        reviewedAt: NOW,
      });
    }
    expect(store.getSnapshot().vocabularyReviews.map((item) => item.id)).toEqual([
      'review-1',
      'review-2',
    ]);
    expect(store.getSnapshot().meta.trimmedVocabularyReviews).toBe(1);
    for (let index = 0; index < 3; index += 1) {
      const session = store.startSession('studio', NOW);
      store.endSession(session.id, NOW);
    }
    expect(store.getSnapshot().sessions).toHaveLength(2);
    expect(store.getSnapshot().meta.trimmedSessions).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(data.get(LEARNING_STORAGE_KEY)!) as unknown).toMatchObject({
      schemaVersion: 1,
    });

    const tight = memoryStorage();
    const byteLimited = new LearningAnalyticsStore({
      storage: tight.storage,
      now: () => new Date(NOW),
      maxStorageBytes: 1_000,
      maxAttempts: 500,
    });
    byteLimited.init();
    for (let index = 0; index < 40; index += 1) {
      byteLimited.recordAttempt({
        id: `long-attempt-identifier-${index}`,
        activityId: 'activity-with-a-long-id',
        exerciseType: 'grammar-correction',
        topic: 'agreement',
        correctness: true,
        skill: 's'.repeat(150),
        timestamp: NOW,
      });
    }
    expect(byteLimited.getUsage().bytes).toBeLessThanOrEqual(1_000);
    expect(byteLimited.getSnapshot().meta.trimmedAttempts).toBeGreaterThan(0);
  });

  it('reports storage write failures honestly without losing in-memory consistency', () => {
    const storage: LearningStorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const store = new LearningAnalyticsStore({ storage, now: () => new Date(NOW) });
    store.init();
    expect(() =>
      store.recordAttempt({
        activityId: 'a',
        exerciseType: 'x',
        topic: 't',
        correctness: true,
        timestamp: NOW,
      }),
    ).toThrowError(/could not be saved/i);
    expect(store.getSnapshot().attempts).toHaveLength(0);
  });

  it('migrates legacy v0 payloads rather than throwing them away', () => {
    const legacy = {
      schemaVersion: 0,
      attempts: [
        {
          id: 'old-1',
          sessionId: 'old-session',
          activityId: 'old-activity',
          exerciseType: 'grammar-correction',
          topic: 'legacy',
          correctness: true,
          errorCategory: 'none',
          timestamp: '2026-01-01T00:00:00.000Z',
          durationMs: 500,
          hintsUsed: 1,
        },
        { id: 'old-2', correctness: false, errorCategory: 'spelling', timestamp: 'garbage' },
        null,
        'not-an-object',
      ],
    };
    const { storage, data } = memoryStorage({
      [LEARNING_STORAGE_KEY]: JSON.stringify(legacy),
    });
    const store = new LearningAnalyticsStore({ storage, now: () => new Date(NOW) });
    const result = store.init();
    expect(result.status).toBe('migrated');
    expect(result.recovered).toBe(false);
    expect(store.getSnapshot().attempts).toHaveLength(2);
    expect(store.getSnapshot().attempts[0]?.id).toBe('old-1');
    expect(store.getSnapshot().attempts[1]?.timestamp).toBe(NOW);
    expect(store.getSnapshot().attempts[1]?.errorCategory).toBe('spelling');
    expect(JSON.parse(data.get(LEARNING_STORAGE_KEY)!).schemaVersion).toBe(1);
  });

  it('recovers from corrupt JSON and schema-invalid payloads and counts recoveries', () => {
    const corrupt = memoryStorage({ [LEARNING_STORAGE_KEY]: '{"schemaVersion":1,' });
    const store = new LearningAnalyticsStore({
      storage: corrupt.storage,
      now: () => new Date(NOW),
    });
    const result = store.init();
    expect(result).toMatchObject({ status: 'recovered', recovered: true, readOnly: false });
    expect(result.reason).toMatch(/JSON/i);
    expect(store.getSnapshot().meta.recoveryCount).toBe(1);
    expect(store.getSnapshot().meta.lastRecoveryAt).toBe(NOW);
    expect(() =>
      store.recordAttempt({
        activityId: 'a',
        exerciseType: 'x',
        topic: 't',
        correctness: true,
        timestamp: NOW,
      }),
    ).not.toThrow();

    const invalid = memoryStorage({
      [LEARNING_STORAGE_KEY]: JSON.stringify({
        schemaVersion: 1,
        recovered: 4,
        meta: { recoveryCount: 2 },
      }),
    });
    const inspected = inspectLearningPayload(
      JSON.parse(invalid.data.get(LEARNING_STORAGE_KEY)!),
      NOW,
    );
    expect(inspected.status).toBe('recovered');
    expect(inspected.state.meta.recoveryCount).toBe(3);
    expect(inspected.reason).toMatch(/schema validation/i);

    const unparsable = inspectLearningPayload('not-json', NOW);
    expect(unparsable.status).toBe('recovered');
    expect(unparsable.state.attempts).toHaveLength(0);
  });

  it('leaves future schema versions untouched and read-only', () => {
    const future = JSON.stringify({ schemaVersion: 99, attempts: [{ id: 'future' }] });
    const { storage, data } = memoryStorage({ [LEARNING_STORAGE_KEY]: future });
    const store = new LearningAnalyticsStore({ storage, now: () => new Date(NOW) });
    const result = store.init();
    expect(result).toMatchObject({ status: 'read-only-future', readOnly: true, recovered: false });
    expect(result.reason).toMatch(/newer/i);
    expect(data.get(LEARNING_STORAGE_KEY)).toBe(future);
    expect(store.isReadOnly()).toBe(true);
    expect(() =>
      store.recordAttempt({
        activityId: 'a',
        exerciseType: 'x',
        topic: 't',
        correctness: true,
        timestamp: NOW,
      }),
    ).toThrowError(/newer|read-only/i);
    expect(data.get(LEARNING_STORAGE_KEY)).toBe(future);
  });

  it('exports versioned data, re-imports with de-duplication and supports deletion scopes', () => {
    const { storage } = memoryStorage();
    const store = new LearningAnalyticsStore({ storage, now: () => new Date(NOW) });
    store.init();
    const session = store.startSession('studio');
    const first = store.recordAttempt({
      activityId: 'a1',
      exerciseType: 'grammar-correction',
      topic: 'agreement',
      correctness: false,
      errorCategory: 'agreement',
    });
    store.recordAttempt({
      activityId: 'a2',
      exerciseType: 'vocabulary',
      topic: 'vocabulary',
      correctness: true,
    });
    store.recordVocabularyReview({ word: 'concise', outcome: 'known' });
    const exported = store.exportData();
    expect(LearningExportSchema.safeParse(exported).success).toBe(true);
    expect(exported.format).toBe(LEARNING_EXPORT_FORMAT);
    expect(exported.exportVersion).toBe(1);
    expect(store.exportData().state.attempts).toHaveLength(2);

    expect(store.deleteAttempt(first.item.id)).toBe(true);
    expect(store.deleteAttempt('missing')).toBe(false);
    expect(store.getSnapshot().attempts).toHaveLength(1);
    expect(() =>
      store.importData({ format: 'wrong', exportVersion: 1, exportedAt: NOW, state: {} }),
    ).toThrowError(/invalid/i);
    expect(() => store.importData({ nonsense: true })).toThrowError(/invalid|failed validation/i);
    const imported = store.importData(exported);
    expect(imported.imported).toBe(true);
    expect(imported.attempts).toBe(2);
    expect(store.getSnapshot().attempts).toHaveLength(2);
    const reimported = store.importData(exported);
    expect(reimported.attempts).toBe(2);
    expect(reimported.vocabularyReviews).toBe(1);

    const deletedSession = store.deleteSession(session.id);
    expect(deletedSession).toEqual({
      sessionDeleted: true,
      attemptsDeleted: 2,
      reviewsKept: true,
    });
    expect(store.getSnapshot().vocabularyReviews).toHaveLength(1);
    expect(store.deleteSession('missing')).toEqual({
      sessionDeleted: false,
      attemptsDeleted: 0,
      reviewsKept: true,
    });
    const cleared = store.clearAll();
    expect(cleared.attempts).toHaveLength(0);
    expect(cleared.sessions).toHaveLength(0);
    expect(cleared.vocabularyReviews).toHaveLength(0);
  });

  it('handles invalid timestamps and duplicates defensively in report/adaptive inputs', () => {
    const state = LearningStateSchema.parse({
      schemaVersion: 1,
      createdAt: NOW,
      updatedAt: NOW,
      sessions: [],
      attempts: [
        attempt({ id: 'dup', timestamp: NOW }),
        attempt({ id: 'dup', timestamp: NOW, correctness: true }),
        attempt({ id: 'bad', timestamp: 'not-a-timestamp' }),
        attempt({ id: 'future', timestamp: '2200-01-01T00:00:00.000Z' }),
      ],
      vocabularyReviews: [
        { id: 'r1', word: 'word', reviewedAt: 'not-a-date', outcome: 'known', context: null },
        { id: 'r2', word: 'word', reviewedAt: NOW, outcome: 'again', context: null },
      ],
      meta: {
        recoveryCount: 0,
        lastRecoveryAt: null,
        trimmedAttempts: 0,
        trimmedVocabularyReviews: 0,
        trimmedSessions: 0,
      },
    });
    const filtered = validAttempts(state.attempts);
    expect(filtered.attempts.map((item) => item.id)).toEqual(['dup']);
    expect(filtered.duplicateIds).toBe(1);
    expect(filtered.invalidTimestamps).toBe(2);
    const summary = summarizeLearning(state);
    expect(summary).toMatchObject({
      totalAttempts: 1,
      correctAttempts: 0,
      accuracy: 0,
      duplicateAttemptIds: 1,
      ignoredInvalidTimestamps: 2,
      vocabularyReviews: 2,
    });
    expect(summary.vocabularyByWord.word?.reviews).toBe(1);
  });
});

describe('deterministic adaptive practice engine (M07)', () => {
  const stateWith = (attempts: Attempt[]) =>
    LearningStateSchema.parse({
      schemaVersion: 1,
      createdAt: NOW,
      updatedAt: NOW,
      sessions: [],
      attempts,
      vocabularyReviews: [],
      meta: {
        recoveryCount: 0,
        lastRecoveryAt: null,
        trimmedAttempts: 0,
        trimmedVocabularyReviews: 0,
        trimmedSessions: 0,
      },
    });

  it('cold start favours foundation coverage deterministically and tolerates empty history', () => {
    const state = stateWith([]);
    const pick = recommendNextActivity(ACTIVITIES, state, { now: NOW });
    expect(pick).toMatchObject({
      mode: 'cold-start',
      deterministic: true,
      algorithm: 'adaptive-score-v1',
    });
    expect(pick.activity.difficulty).toBe('foundation');
    expect(pick.reasons.map((reason) => reason.code)).toContain('cold-start');
    expect(pick.reasons.every((reason) => reason.explanation.length > 0)).toBe(true);
    expect(pick.mastery.attempts).toBe(0);
    // Replays are identical regardless of input order.
    const reversed = recommendNextActivity([...ACTIVITIES].reverse(), state, { now: NOW });
    expect(reversed.activity.id).toBe(pick.activity.id);
    expect(reversed.score).toBe(pick.score);
    // Excluding the chosen item changes the recommendation.
    const next = recommendNextActivity(ACTIVITIES, state, {
      now: NOW,
      excludeIds: [pick.activity.id],
    });
    expect(next.activity.id).not.toBe(pick.activity.id);
  });

  it('raises foundation remediation after repeated incorrect answers', () => {
    const attempts = [1, 2, 3].map((index) =>
      attempt({
        id: `wrong-${index}`,
        activityId: 'g-agree-2',
        topic: 'agreement',
        correctness: false,
        errorCategory: 'agreement',
        timestamp: `2026-03-09T10:0${index}:00.000Z`,
      }),
    );
    const state = stateWith(attempts);
    const pick = recommendNextActivity(ACTIVITIES, state, { now: NOW });
    expect(pick.topic).toBe('agreement');
    expect(pick.mode).toBe('remediate');
    expect(pick.activity.difficulty).toBe('foundation');
    expect(pick.reasons.map((reason) => reason.code)).toContain('repeated-incorrect');
    expect(
      pick.reasons.find((reason) => reason.code === 'repeated-incorrect')?.explanation,
    ).toMatch(/last two attempts/i);
  });

  it('shifts challenge toward stretch activities after repeated correct answers', () => {
    const attempts = [1, 2, 3].map((index) =>
      attempt({
        id: `right-${index}`,
        activityId: 'g-agree-2',
        topic: 'agreement',
        correctness: true,
        errorCategory: 'none',
        timestamp: `2026-03-09T10:0${index}:00.000Z`,
      }),
    );
    const state = stateWith(attempts);
    const pick = recommendNextActivity(ACTIVITIES, state, { now: NOW });
    // Unpractised topics are still prioritised for coverage, but the agreement
    // topic itself is now scheduled as a stretch activity rather than foundation review.
    expect(pick.reasons.map((reason) => reason.code)).toContain('under-practiced-topic');
    const stretched = recommendNextActivity(ACTIVITIES, state, {
      now: NOW,
      topic: 'agreement',
    });
    expect(stretched.topic).toBe('agreement');
    expect(stretched.mode).toBe('stretch');
    expect(stretched.activity.id).toBe('g-agree-2');
    expect(stretched.reasons.map((reason) => reason.code)).toContain('repeated-correct');
    expect(
      stretched.reasons.find((reason) => reason.code === 'repeated-correct')?.weight,
    ).toBeGreaterThan(0);
  });

  it('balances mixed topics and respects under-practised and sparse histories', () => {
    const attempts = [1, 2, 3, 4].map((index) =>
      attempt({
        id: `ag-${index}`,
        activityId: 'g-agree-1',
        topic: 'agreement',
        correctness: true,
        errorCategory: 'none',
        timestamp: `2026-03-08T10:0${index}:00.000Z`,
      }),
    );
    const state = stateWith(attempts);
    const pick = recommendNextActivity(ACTIVITIES, state, { now: NOW });
    expect(pick.topic).not.toBe('agreement');
    expect(pick.reasons.map((reason) => reason.code)).toContain('under-practiced-topic');
    // Topic filter still returns within the requested topic when possible.
    const restricted = recommendNextActivity(ACTIVITIES, state, {
      now: NOW,
      topic: 'agreement',
    });
    expect(restricted.topic).toBe('agreement');
    // Sparse single-attempt history on another topic produces an explanation, not a crash.
    const sparse = stateWith([
      attempt({
        id: 'only',
        topic: 'vocabulary',
        activityId: 'v-context-1',
        correctness: true,
        errorCategory: 'none',
        timestamp: '2026-03-09T00:00:00.000Z',
      }),
    ]);
    const sparsePick = recommendNextActivity(ACTIVITIES, sparse, { now: NOW });
    expect(sparsePick.reasons.length).toBeGreaterThan(0);
    expect(sparsePick.activity).toBeDefined();
  });

  it('schedules review after inactivity and records days since practice', () => {
    const attempts = [1, 2, 3].map((index) =>
      attempt({
        id: `old-${index}`,
        activityId: 'g-agree-2',
        topic: 'agreement',
        correctness: false,
        errorCategory: 'agreement',
        timestamp: `2026-02-20T10:00:00.000Z`,
      }),
    );
    const pick = recommendNextActivity(ACTIVITIES, stateWith(attempts), {
      now: '2026-03-10T10:00:00.000Z',
      inactivityDays: 7,
    });
    expect(pick.topic).toBe('agreement');
    expect(pick.reasons.map((reason) => reason.code)).toContain('inactivity-review');
    expect(pick.mastery.daysSincePractice).toBeGreaterThanOrEqual(18);
    // Fresh practice does not trigger inactivity review.
    const fresh = stateWith(
      attempts.map((item) => ({ ...item, timestamp: '2026-03-09T10:00:00.000Z' })),
    );
    const freshPick = recommendNextActivity(ACTIVITIES, fresh, { now: NOW, inactivityDays: 7 });
    expect(freshPick.reasons.map((reason) => reason.code)).not.toContain('inactivity-review');
  });

  it('avoids immediate same-activity repeats and handles duplicates, invalid dates and missing exclusions', () => {
    const state = stateWith([
      attempt({
        id: 'a',
        activityId: 'g-agree-1',
        topic: 'agreement',
        correctness: true,
        errorCategory: 'none',
        timestamp: '2026-03-09T10:00:00.000Z',
      }),
      attempt({
        id: 'a',
        activityId: 'g-agree-1',
        topic: 'agreement',
        correctness: false,
        errorCategory: 'agreement',
        timestamp: '2026-03-09T11:00:00.000Z',
      }),
      attempt({
        id: 'invalid',
        activityId: 'g-agree-1',
        topic: 'agreement',
        correctness: false,
        errorCategory: 'agreement',
        timestamp: 'not-a-date',
      }),
    ]);
    const pick = recommendNextActivity(ACTIVITIES, state, {
      now: NOW,
      previousActivityId: 'g-agree-1',
      excludeIds: ['non-existent'],
    });
    expect(pick.activity.id).not.toBe('g-agree-1');
    const truthy = recommendNextActivity(ACTIVITIES, state, {
      now: NOW,
      maxDifficulty: 'foundation',
    });
    expect(truthy.activity.difficulty).toBe('foundation');
    // Invalid activity entries are ignored; an empty catalogue after exclusion throws.
    const withInvalid = recommendNextActivity(
      [
        ...ACTIVITIES,
        {
          id: '',
          title: '',
          topic: '',
          skill: '',
          kind: 'mixed',
          difficulty: 'foundation',
        } as AdaptiveActivity,
      ],
      state,
      { now: NOW },
    );
    expect(withInvalid.activity.id).toBeTruthy();
    expect(() => recommendNextActivity([], state, { now: NOW })).toThrowError(
      /At least one valid adaptive activity/i,
    );
    expect(() =>
      recommendNextActivity(ACTIVITIES, state, {
        now: NOW,
        excludeIds: ACTIVITIES.map((activity) => activity.id),
      }),
    ).toThrowError(/At least one valid adaptive activity/i);
  });

  it('produces byte-identical recommendations on deterministic replay', () => {
    const state = stateWith(
      [1, 2, 3, 4, 5].map((index) =>
        attempt({
          id: `r-${index}`,
          activityId: index % 2 === 0 ? 'g-agree-1' : 'g-agree-2',
          topic: 'agreement',
          correctness: index % 3 !== 0,
          errorCategory: index % 3 === 0 ? 'agreement' : 'none',
          timestamp: `2026-03-0${index + 1}T10:00:00.000Z`,
        }),
      ),
    );
    const a = JSON.stringify(recommendNextActivity(ACTIVITIES, state, { now: NOW }));
    const b = JSON.stringify(
      recommendNextActivity(structuredClone(ACTIVITIES), structuredClone(state), { now: NOW }),
    );
    expect(a).toBe(b);
  });
});
