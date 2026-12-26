import {
  isValidTimestamp,
  type Attempt,
  type AttemptErrorCategory,
  type LearningState,
  type VocabularyReview,
} from './schema';

export interface TopicSummary {
  topic: string;
  attempts: number;
  correct: number;
  accuracy: number;
  lastPracticedAt: string | null;
  errorCategories: Partial<Record<AttemptErrorCategory, number>>;
  recentResults: boolean[];
}

export interface LearningSummary {
  totalAttempts: number;
  correctAttempts: number;
  accuracy: number;
  validTimestamps: number;
  ignoredInvalidTimestamps: number;
  duplicateAttemptIds: number;
  topics: TopicSummary[];
  vocabularyReviews: number;
  vocabularyByWord: Record<
    string,
    {
      reviews: number;
      lastOutcome: VocabularyReview['outcome'];
      lastReviewedAt: string;
      outcomes: Record<string, number>;
    }
  >;
}

/** Defensive de-duplication (first occurrence wins) and invalid-timestamp filtering. */
export function validAttempts(attempts: readonly Attempt[]): {
  attempts: Attempt[];
  duplicateIds: number;
  invalidTimestamps: number;
} {
  const seen = new Set<string>();
  const valid: Attempt[] = [];
  let duplicateIds = 0;
  let invalidTimestamps = 0;
  for (const attempt of attempts) {
    if (seen.has(attempt.id)) {
      duplicateIds += 1;
      continue;
    }
    seen.add(attempt.id);
    if (!isValidTimestamp(attempt.timestamp)) {
      invalidTimestamps += 1;
      continue;
    }
    valid.push(attempt);
  }
  return { attempts: valid, duplicateIds, invalidTimestamps };
}

export function summarizeLearning(state: LearningState): LearningSummary {
  const { attempts, duplicateIds, invalidTimestamps } = validAttempts(state.attempts);
  const byTopic = new Map<string, TopicSummary>();
  let correctAttempts = 0;
  for (const attempt of attempts) {
    if (attempt.correctness) correctAttempts += 1;
    const existing =
      byTopic.get(attempt.topic) ??
      ({
        topic: attempt.topic,
        attempts: 0,
        correct: 0,
        accuracy: 0,
        lastPracticedAt: null,
        errorCategories: {},
        recentResults: [],
      } satisfies TopicSummary);
    existing.attempts += 1;
    if (attempt.correctness) existing.correct += 1;
    existing.errorCategories[attempt.errorCategory] =
      (existing.errorCategories[attempt.errorCategory] ?? 0) + 1;
    existing.recentResults = [...existing.recentResults, attempt.correctness].slice(-8);
    if (
      existing.lastPracticedAt === null ||
      Date.parse(attempt.timestamp) >= Date.parse(existing.lastPracticedAt)
    ) {
      existing.lastPracticedAt = attempt.timestamp;
    }
    byTopic.set(attempt.topic, existing);
  }
  const topics = [...byTopic.values()]
    .map((topic) => ({
      ...topic,
      accuracy:
        topic.attempts === 0 ? 0 : Math.round((topic.correct / topic.attempts) * 1000) / 1000,
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));

  const vocabularyByWord: LearningSummary['vocabularyByWord'] = {};
  for (const review of state.vocabularyReviews) {
    if (!isValidTimestamp(review.reviewedAt)) continue;
    const word = review.word.toLowerCase();
    const entry =
      vocabularyByWord[word] ??
      ({
        reviews: 0,
        lastOutcome: review.outcome,
        lastReviewedAt: review.reviewedAt,
        outcomes: {},
      } satisfies LearningSummary['vocabularyByWord'][string]);
    entry.reviews += 1;
    entry.outcomes[review.outcome] = (entry.outcomes[review.outcome] ?? 0) + 1;
    if (Date.parse(review.reviewedAt) >= Date.parse(entry.lastReviewedAt)) {
      entry.lastOutcome = review.outcome;
      entry.lastReviewedAt = review.reviewedAt;
    }
    vocabularyByWord[word] = entry;
  }

  return {
    totalAttempts: attempts.length,
    correctAttempts,
    accuracy:
      attempts.length === 0 ? 0 : Math.round((correctAttempts / attempts.length) * 1000) / 1000,
    validTimestamps: attempts.length,
    ignoredInvalidTimestamps: invalidTimestamps,
    duplicateAttemptIds: duplicateIds,
    topics,
    vocabularyReviews: state.vocabularyReviews.length,
    vocabularyByWord,
  };
}

/** Deterministic review reminder date policy (not a memory-science guarantee). */
export function nextVocabularyReviewIntervalDays(outcome: VocabularyReview['outcome']): number {
  switch (outcome) {
    case 'again':
      return 0;
    case 'review':
      return 1;
    case 'known':
      return 3;
  }
}
