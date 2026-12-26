import {
  LEARNING_LIMITS,
  LEARNING_STORAGE_KEY,
  LearningExportSchema,
  LearningStateSchema,
  createDefaultLearningState,
  isValidTimestamp,
  type Attempt,
  type LearningExport,
  type LearningState,
  type LearningSession,
  type VocabularyOutcome,
  type VocabularyReview,
} from './schema';

export type LearningErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_TIMESTAMP'
  | 'INVALID_EXPORT'
  | 'FUTURE_VERSION'
  | 'STORAGE_WRITE_FAILED'
  | 'READ_ONLY';

export class LearningAnalyticsError extends Error {
  constructor(
    public readonly code: LearningErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LearningAnalyticsError';
  }
}

export interface LearningStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LearningStoreOptions {
  storage?: LearningStorageLike | null;
  key?: string;
  now?: () => Date;
  idFactory?: () => string;
  maxAttempts?: number;
  maxSessions?: number;
  maxVocabularyReviews?: number;
  maxStorageBytes?: number;
}

export interface InitResult {
  state: LearningState;
  status: 'default' | 'valid' | 'migrated' | 'recovered' | 'read-only-future';
  recovered: boolean;
  readOnly: boolean;
  reason: string | null;
}

export interface AttemptInput {
  id?: string;
  sessionId?: string;
  activityId: string;
  exerciseType: string;
  topic: string;
  skill?: string;
  correctness: boolean;
  errorCategory?: Attempt['errorCategory'];
  timestamp?: string;
  durationMs?: number;
  hintsUsed?: number;
}

export interface VocabularyReviewInput {
  id?: string;
  word: string;
  reviewedAt?: string;
  outcome: VocabularyOutcome;
  context?: string | null;
}

export interface RecordResult<T> {
  item: T;
  stored: boolean;
  duplicate: boolean;
  dropped: number;
}

export interface StorageUsage {
  bytes: number;
  maxBytes: number;
  attempts: number;
  vocabularyReviews: number;
  sessions: number;
  trimmedAttempts: number;
  trimmedVocabularyReviews: number;
  trimmedSessions: number;
}

function defaultStorage(): LearningStorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function bytesOf(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

function migrateLegacy(raw: unknown, now: string): LearningState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = raw as Record<string, unknown>;
  const legacyVersion = candidate.schemaVersion ?? candidate.version;
  if (legacyVersion !== 0) return null;
  const base = createDefaultLearningState(now);
  const attempts: Attempt[] = [];
  const legacyAttempts = Array.isArray(candidate.attempts) ? candidate.attempts : [];
  for (const [index, item] of legacyAttempts.entries()) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const timestamp = isValidTimestamp(row.timestamp) ? row.timestamp : now;
    const parsed = AttemptSchemaLike({
      id: typeof row.id === 'string' ? row.id : `legacy-${index + 1}`,
      sessionId: typeof row.sessionId === 'string' ? row.sessionId : 'legacy-session',
      activityId: typeof row.activityId === 'string' ? row.activityId : 'legacy-activity',
      exerciseType: typeof row.exerciseType === 'string' ? row.exerciseType : 'legacy',
      topic: typeof row.topic === 'string' ? row.topic : 'general',
      correctness: row.correctness === true,
      errorCategory: typeof row.errorCategory === 'string' ? row.errorCategory : 'other',
      timestamp,
      durationMs: typeof row.durationMs === 'number' ? row.durationMs : 0,
      hintsUsed: typeof row.hintsUsed === 'number' ? row.hintsUsed : 0,
    });
    if (parsed) attempts.push(parsed);
  }
  return {
    ...base,
    attempts: attempts.slice(-LEARNING_LIMITS.maxAttempts),
  };
}

function AttemptSchemaLike(value: unknown): Attempt | null {
  const base = LearningStateSchema.shape.attempts.element.safeParse(value);
  return base.success ? base.data : null;
}

/**
 * Local, schema-versioned learning analytics store. No network access.
 * Corrupt or future-version payloads are never trusted or overwritten.
 */
export class LearningAnalyticsStore {
  private readonly storage: LearningStorageLike | null;
  private readonly key: string;
  private readonly now: () => Date;
  private readonly idFactory: () => string;
  private readonly maxAttempts: number;
  private readonly maxSessions: number;
  private readonly maxVocabularyReviews: number;
  private readonly maxStorageBytes: number;
  private state: LearningState;
  private initialized = false;
  private readOnly = false;
  private counter = 0;

  constructor(options: LearningStoreOptions = {}) {
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
    this.key = options.key ?? 'lexion.learning.analytics.v1';
    this.now = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? (() => `learning-${Date.now()}-${(this.counter += 1)}`);
    this.maxAttempts = Math.max(1, options.maxAttempts ?? LEARNING_LIMITS.maxAttempts);
    this.maxSessions = Math.max(1, options.maxSessions ?? LEARNING_LIMITS.maxSessions);
    this.maxVocabularyReviews = Math.max(
      1,
      options.maxVocabularyReviews ?? LEARNING_LIMITS.maxVocabularyReviews,
    );
    this.maxStorageBytes = Math.max(
      1_000,
      options.maxStorageBytes ?? LEARNING_LIMITS.maxStorageBytes,
    );
    this.state = createDefaultLearningState(this.now().toISOString());
  }

  private nextId(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.idFactory()}-${this.counter}`.slice(0, 80);
  }

  private persist(next: LearningState): void {
    if (this.readOnly) {
      throw new LearningAnalyticsError(
        'READ_ONLY',
        'Stored learning analytics use a newer schema version; this store is read-only.',
      );
    }
    const enforced = this.enforceLimits(next);
    if (!this.storage) {
      this.state = enforced;
      return;
    }
    try {
      this.storage.setItem(this.key, JSON.stringify(enforced));
      this.state = enforced;
    } catch (error) {
      throw new LearningAnalyticsError(
        'STORAGE_WRITE_FAILED',
        `Learning analytics could not be saved: ${error instanceof Error ? error.message : 'unknown storage error'}`,
      );
    }
  }

  private enforceLimits(input: LearningState): LearningState {
    let attempts = input.attempts.slice();
    let reviews = input.vocabularyReviews.slice();
    let sessions = input.sessions.slice();
    let trimmedAttempts = input.meta.trimmedAttempts;
    let trimmedVocabularyReviews = input.meta.trimmedVocabularyReviews;
    let trimmedSessions = input.meta.trimmedSessions;

    if (attempts.length > this.maxAttempts) {
      const drop = attempts.length - this.maxAttempts;
      attempts = attempts.slice(drop);
      trimmedAttempts += drop;
    }
    if (reviews.length > this.maxVocabularyReviews) {
      const drop = reviews.length - this.maxVocabularyReviews;
      reviews = reviews.slice(drop);
      trimmedVocabularyReviews += drop;
    }
    if (sessions.length > this.maxSessions) {
      const drop = sessions.length - this.maxSessions;
      sessions = sessions.slice(drop);
      trimmedSessions += drop;
    }
    let next: LearningState = {
      ...input,
      attempts,
      vocabularyReviews: reviews,
      sessions,
      meta: {
        ...input.meta,
        trimmedAttempts,
        trimmedVocabularyReviews,
        trimmedSessions,
      },
    };
    while (
      bytesOf(next) > this.maxStorageBytes &&
      (next.attempts.length > 0 || next.vocabularyReviews.length > 0)
    ) {
      if (next.attempts.length >= next.vocabularyReviews.length && next.attempts.length > 0) {
        next = {
          ...next,
          attempts: next.attempts.slice(1),
          meta: { ...next.meta, trimmedAttempts: next.meta.trimmedAttempts + 1 },
        };
      } else {
        next = {
          ...next,
          vocabularyReviews: next.vocabularyReviews.slice(1),
          meta: {
            ...next.meta,
            trimmedVocabularyReviews: next.meta.trimmedVocabularyReviews + 1,
          },
        };
      }
    }
    return next;
  }

  init(): InitResult {
    const nowIso = this.now().toISOString();
    const fallback = createDefaultLearningState(nowIso);
    if (!this.storage) {
      this.state = fallback;
      this.initialized = true;
      return {
        state: this.getSnapshot(),
        status: 'default',
        recovered: false,
        readOnly: false,
        reason: null,
      };
    }
    let rawText: string | null;
    try {
      rawText = this.storage.getItem(this.key);
    } catch {
      rawText = null;
    }
    if (rawText === null) {
      this.state = fallback;
      this.initialized = true;
      this.readOnly = false;
      return {
        state: this.getSnapshot(),
        status: 'default',
        recovered: false,
        readOnly: false,
        reason: null,
      };
    }
    let parsed: unknown;
    let parseFailed = false;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parseFailed = true;
    }
    if (!parseFailed) {
      const record = parsed as Record<string, unknown>;
      const version = record && typeof record === 'object' ? record.schemaVersion : undefined;
      if (typeof version === 'number' && version > 1) {
        // Future schema: retain in memory for inspection, never overwrite.
        this.readOnly = true;
        this.initialized = true;
        const candidate = LearningStateSchema.safeParse(parsed);
        this.state = candidate.success ? candidate.data : fallback;
        return {
          state: this.getSnapshot(),
          status: 'read-only-future',
          recovered: false,
          readOnly: true,
          reason: `Unsupported newer learning analytics schema version ${version}; data was left untouched.`,
        };
      }
      if (version === 0 || version === undefined) {
        const migrated = migrateLegacy(parsed, nowIso);
        if (migrated) {
          this.readOnly = false;
          this.state = migrated;
          this.initialized = true;
          this.persist(migrated);
          return {
            state: this.getSnapshot(),
            status: 'migrated',
            recovered: false,
            readOnly: false,
            reason: null,
          };
        }
      }
      const valid = LearningStateSchema.safeParse(parsed);
      if (valid.success) {
        this.readOnly = false;
        this.state = valid.data;
        this.initialized = true;
        this.persist(this.state);
        return {
          state: this.getSnapshot(),
          status: 'valid',
          recovered: false,
          readOnly: false,
          reason: null,
        };
      }
    }
    // Corrupt payload: reset to a clean state and record recovery metadata.
    const recovered: LearningState = {
      ...fallback,
      meta: {
        ...fallback.meta,
        recoveryCount: 1 + (this.recoveryCountFromCorrupt(rawText) ?? 0),
        lastRecoveryAt: nowIso,
      },
    };
    this.readOnly = false;
    this.state = recovered;
    this.initialized = true;
    try {
      this.storage.setItem(this.key, JSON.stringify(recovered));
    } catch {
      // In-memory recovery still allows the app to work.
    }
    return {
      state: this.getSnapshot(),
      status: 'recovered',
      recovered: true,
      readOnly: false,
      reason: parseFailed ? 'Stored JSON was corrupt.' : 'Stored data failed schema validation.',
    };
  }

  private recoveryCountFromCorrupt(raw: string | null): number | null {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { meta?: { recoveryCount?: unknown } };
      return typeof parsed?.meta?.recoveryCount === 'number' &&
        Number.isFinite(parsed.meta.recoveryCount)
        ? Math.max(0, Math.floor(parsed.meta.recoveryCount))
        : null;
    } catch {
      return null;
    }
  }

  private ensureInitialized(): void {
    if (!this.initialized) this.init();
  }

  getSnapshot(): LearningState {
    return structuredClone(this.state);
  }

  isReadOnly(): boolean {
    return this.readOnly;
  }

  getUsage(): StorageUsage {
    return {
      bytes: bytesOf(this.state),
      maxBytes: this.maxStorageBytes,
      attempts: this.state.attempts.length,
      vocabularyReviews: this.state.vocabularyReviews.length,
      sessions: this.state.sessions.length,
      trimmedAttempts: this.state.meta.trimmedAttempts,
      trimmedVocabularyReviews: this.state.meta.trimmedVocabularyReviews,
      trimmedSessions: this.state.meta.trimmedSessions,
    };
  }

  startSession(kind: LearningSession['kind'] = 'studio', startedAt?: string): LearningSession {
    this.ensureInitialized();
    const timestamp = startedAt ?? this.now().toISOString();
    if (!isValidTimestamp(timestamp)) {
      throw new LearningAnalyticsError('INVALID_TIMESTAMP', 'Session start timestamp is invalid.');
    }
    const open = this.state.sessions.find((session) => session.endedAt === null);
    if (open) return open;
    const session: LearningSession = {
      id: this.nextId('session'),
      kind,
      startedAt: timestamp,
      endedAt: null,
    };
    const next: LearningState = {
      ...this.state,
      updatedAt: this.now().toISOString(),
      sessions: [...this.state.sessions, session],
    };
    this.persist(next);
    return session;
  }

  endSession(sessionId: string, endedAt?: string): LearningSession | null {
    this.ensureInitialized();
    const timestamp = endedAt ?? this.now().toISOString();
    if (!isValidTimestamp(timestamp)) {
      throw new LearningAnalyticsError('INVALID_TIMESTAMP', 'Session end timestamp is invalid.');
    }
    const existing = this.state.sessions.find((session) => session.id === sessionId);
    if (!existing) return null;
    const updated: LearningSession = { ...existing, endedAt: timestamp };
    this.persist({
      ...this.state,
      updatedAt: this.now().toISOString(),
      sessions: this.state.sessions.map((session) =>
        session.id === sessionId ? updated : session,
      ),
    });
    return updated;
  }

  recordAttempt(input: AttemptInput): RecordResult<Attempt> {
    this.ensureInitialized();
    const timestamp = input.timestamp ?? this.now().toISOString();
    if (!isValidTimestamp(timestamp)) {
      throw new LearningAnalyticsError(
        'INVALID_TIMESTAMP',
        'Attempt timestamp must be a valid ISO date between years 2000 and 2100.',
      );
    }
    const candidate = AttemptSchemaLike({
      id: input.id ?? this.nextId('attempt'),
      sessionId: input.sessionId ?? this.state.sessions.at(-1)?.id ?? 'unassigned',
      activityId: input.activityId,
      exerciseType: input.exerciseType,
      topic: input.topic,
      ...(input.skill !== undefined ? { skill: input.skill } : {}),
      correctness: input.correctness,
      errorCategory: input.errorCategory ?? (input.correctness ? 'none' : 'other'),
      timestamp,
      durationMs: input.durationMs ?? 0,
      hintsUsed: input.hintsUsed ?? 0,
    });
    if (!candidate) {
      throw new LearningAnalyticsError('INVALID_INPUT', 'Attempt input failed schema validation.');
    }
    const duplicate = this.state.attempts.some((attempt) => attempt.id === candidate.id);
    if (duplicate) {
      const existing = this.state.attempts.find((attempt) => attempt.id === candidate.id)!;
      return { item: existing, stored: false, duplicate: true, dropped: 0 };
    }
    const beforeCount = this.state.attempts.length;
    const next = {
      ...this.state,
      updatedAt: this.now().toISOString(),
      attempts: [...this.state.attempts, candidate],
    };
    this.persist(next);
    const dropped = Math.max(0, beforeCount + 1 - this.state.attempts.length);
    return { item: candidate, stored: true, duplicate: false, dropped };
  }

  recordVocabularyReview(input: VocabularyReviewInput): RecordResult<VocabularyReview> {
    this.ensureInitialized();
    const reviewedAt = input.reviewedAt ?? this.now().toISOString();
    if (!isValidTimestamp(reviewedAt)) {
      throw new LearningAnalyticsError(
        'INVALID_TIMESTAMP',
        'Vocabulary review timestamp is invalid.',
      );
    }
    const word = input.word.trim().toLowerCase().slice(0, 64);
    if (!word) {
      throw new LearningAnalyticsError('INVALID_INPUT', 'Vocabulary review needs a word.');
    }
    const parsed = LearningStateSchema.shape.vocabularyReviews.element.safeParse({
      id: input.id ?? this.nextId('review'),
      word,
      reviewedAt,
      outcome: input.outcome,
      context: input.context ? input.context.slice(0, 300) : null,
    });
    if (!parsed.success) {
      throw new LearningAnalyticsError(
        'INVALID_INPUT',
        'Vocabulary review input failed validation.',
      );
    }
    const candidate = parsed.data;
    const duplicate = this.state.vocabularyReviews.some((review) => review.id === candidate.id);
    if (duplicate) {
      const existing = this.state.vocabularyReviews.find((review) => review.id === candidate.id)!;
      return { item: existing, stored: false, duplicate: true, dropped: 0 };
    }
    const beforeCount = this.state.vocabularyReviews.length;
    this.persist({
      ...this.state,
      updatedAt: this.now().toISOString(),
      vocabularyReviews: [...this.state.vocabularyReviews, candidate],
    });
    return {
      item: candidate,
      stored: true,
      duplicate: false,
      dropped: Math.max(0, beforeCount + 1 - this.state.vocabularyReviews.length),
    };
  }

  deleteAttempt(id: string): boolean {
    this.ensureInitialized();
    if (!this.state.attempts.some((attempt) => attempt.id === id)) return false;
    this.persist({
      ...this.state,
      updatedAt: this.now().toISOString(),
      attempts: this.state.attempts.filter((attempt) => attempt.id !== id),
    });
    return true;
  }

  deleteSession(sessionId: string): {
    sessionDeleted: boolean;
    attemptsDeleted: number;
    reviewsKept: true;
  } {
    this.ensureInitialized();
    const sessionExists = this.state.sessions.some((session) => session.id === sessionId);
    const remaining = this.state.attempts.filter((attempt) => attempt.sessionId !== sessionId);
    const attemptsDeleted = this.state.attempts.length - remaining.length;
    if (!sessionExists && attemptsDeleted === 0) {
      return { sessionDeleted: false, attemptsDeleted: 0, reviewsKept: true };
    }
    this.persist({
      ...this.state,
      updatedAt: this.now().toISOString(),
      sessions: this.state.sessions.filter((session) => session.id !== sessionId),
      attempts: remaining,
    });
    return { sessionDeleted: sessionExists, attemptsDeleted, reviewsKept: true };
  }

  clearAll(): LearningState {
    this.ensureInitialized();
    const fresh = createDefaultLearningState(this.now().toISOString());
    this.state = fresh;
    this.readOnly = false;
    if (this.storage) {
      try {
        this.storage.setItem(this.key, JSON.stringify(fresh));
      } catch (error) {
        throw new LearningAnalyticsError(
          'STORAGE_WRITE_FAILED',
          `Could not clear learning analytics: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }
    return this.getSnapshot();
  }

  exportData(exportedAt?: string): LearningExport {
    this.ensureInitialized();
    const timestamp = exportedAt ?? this.now().toISOString();
    return LearningExportSchema.parse({
      format: 'lexion-learning-export',
      exportVersion: 1,
      exportedAt: isValidTimestamp(timestamp) ? timestamp : this.now().toISOString(),
      state: this.getSnapshot(),
    });
  }

  importData(raw: unknown): {
    imported: boolean;
    attempts: number;
    vocabularyReviews: number;
    duplicateAttempts: number;
  } {
    this.ensureInitialized();
    if (this.readOnly) {
      throw new LearningAnalyticsError('READ_ONLY', 'The local analytics store is read-only.');
    }
    let stateCandidate: unknown = raw;
    if (typeof raw === 'object' && raw !== null && 'format' in raw) {
      const parsedExport = LearningExportSchema.safeParse(raw);
      if (!parsedExport.success) {
        throw new LearningAnalyticsError(
          'INVALID_EXPORT',
          'The learning analytics export file is invalid.',
        );
      }
      stateCandidate = parsedExport.data.state;
    }
    const parsedState = LearningStateSchema.safeParse(stateCandidate);
    if (!parsedState.success) {
      throw new LearningAnalyticsError(
        'INVALID_EXPORT',
        'The learning analytics data failed validation.',
      );
    }
    const incoming = parsedState.data;
    const existingAttemptIds = new Set(this.state.attempts.map((attempt) => attempt.id));
    const mergedAttempts = [...this.state.attempts];
    let duplicateAttempts = 0;
    for (const attempt of incoming.attempts) {
      if (existingAttemptIds.has(attempt.id)) {
        duplicateAttempts += 1;
        continue;
      }
      existingAttemptIds.add(attempt.id);
      mergedAttempts.push(attempt);
    }
    const reviewIds = new Set(this.state.vocabularyReviews.map((review) => review.id));
    const mergedReviews = [...this.state.vocabularyReviews];
    for (const review of incoming.vocabularyReviews) {
      if (reviewIds.has(review.id)) continue;
      reviewIds.add(review.id);
      mergedReviews.push(review);
    }
    const sessionIds = new Set(this.state.sessions.map((session) => session.id));
    const mergedSessions = [...this.state.sessions];
    for (const session of incoming.sessions) {
      if (sessionIds.has(session.id)) continue;
      sessionIds.add(session.id);
      mergedSessions.push(session);
    }
    this.persist({
      ...this.state,
      updatedAt: this.now().toISOString(),
      sessions: mergedSessions,
      attempts: mergedAttempts,
      vocabularyReviews: mergedReviews,
    });
    return {
      imported: true,
      attempts: this.state.attempts.length,
      vocabularyReviews: this.state.vocabularyReviews.length,
      duplicateAttempts,
    };
  }
}

/** Pure corruption/migration check used by tests and external audit scripts. */
export function inspectLearningPayload(raw: unknown, nowIso: string): InitResult {
  const data = new Map<string, string>();
  const memory: LearningStorageLike = {
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
  };
  let serialized: string | null;
  try {
    serialized = typeof raw === 'string' ? raw : JSON.stringify(raw);
  } catch {
    serialized = 'not-json';
  }
  if (serialized !== null) memory.setItem(LEARNING_STORAGE_KEY, serialized);
  const store = new LearningAnalyticsStore({
    storage: memory,
    now: () => new Date(nowIso),
  });
  return store.init();
}
