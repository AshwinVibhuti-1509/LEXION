import { summarizeLearning, validAttempts } from './analytics';
import { AdaptiveActivitySchema, type AdaptiveActivity, type LearningState } from './schema';

export interface AdaptiveSelectionOptions {
  now?: string | Date;
  inactivityDays?: number;
  previousActivityId?: string | null;
  excludeIds?: readonly string[];
  topic?: string;
  maxDifficulty?: AdaptiveActivity['difficulty'];
}

export interface AdaptiveReason {
  code:
    | 'cold-start'
    | 'repeated-incorrect'
    | 'repeated-correct'
    | 'under-practiced-topic'
    | 'inactivity-review'
    | 'spaced-repeat-avoidance'
    | 'mixed-topic-balance'
    | 'difficulty-fit'
    | 'catalog-order-tiebreak';
  explanation: string;
  weight: number;
}

export interface AdaptiveRecommendation {
  activity: AdaptiveActivity;
  topic: string;
  score: number;
  mode: 'cold-start' | 'remediate' | 'review' | 'stretch' | 'balanced';
  mastery: {
    attempts: number;
    accuracy: number;
    lastPracticedAt: string | null;
    daysSincePractice: number | null;
  };
  reasons: AdaptiveReason[];
  deterministic: true;
  algorithm: 'adaptive-score-v1';
}

const DIFFICULTY_RANK: Record<AdaptiveActivity['difficulty'], number> = {
  foundation: 0,
  intermediate: 1,
  advanced: 2,
};

function round(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function timestampMs(value: string | Date): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

/**
 * Deterministic, explainable next-activity selection.
 *
 * Inputs: a candidate activity catalogue and the local learning snapshot.
 * The same catalogue, snapshot and clock always produce the same choice.
 * It is a transparent heuristic scheduling policy, not a claim of measured
 * learning efficacy.
 */
export function recommendNextActivity(
  activities: readonly AdaptiveActivity[],
  state: LearningState,
  options: AdaptiveSelectionOptions = {},
): AdaptiveRecommendation {
  const parsed = activities
    .map((activity) => AdaptiveActivitySchema.safeParse(activity))
    .filter((result): result is { success: true; data: AdaptiveActivity } => result.success)
    .map((result) => result.data);
  if (parsed.length === 0) {
    throw new Error('At least one valid adaptive activity is required.');
  }
  const deduped: AdaptiveActivity[] = [];
  const seen = new Set<string>();
  for (const activity of parsed) {
    if (seen.has(activity.id)) continue;
    seen.add(activity.id);
    deduped.push(activity);
  }
  const exclude = new Set(options.excludeIds ?? []);
  let candidates = deduped.filter((activity) => !exclude.has(activity.id));
  if (options.topic) {
    const byTopic = candidates.filter((activity) => activity.topic === options.topic);
    if (byTopic.length > 0) candidates = byTopic;
  }
  if (options.maxDifficulty) {
    const maxRank = DIFFICULTY_RANK[options.maxDifficulty];
    const within = candidates.filter((activity) => DIFFICULTY_RANK[activity.difficulty] <= maxRank);
    if (within.length > 0) candidates = within;
  }
  if (options.previousActivityId && candidates.length > 1) {
    candidates = candidates.filter((activity) => activity.id !== options.previousActivityId);
  }
  // Deterministic tie-break: id ascending, independent of map/insertion order.
  candidates = [...candidates].sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) {
    throw new Error('At least one valid adaptive activity is required after exclusions.');
  }

  const nowMs = options.now ? timestampMs(options.now) : Date.now();
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const inactivityThresholdMs = Math.max(1, options.inactivityDays ?? 7) * 86_400_000;
  const summary = summarizeLearning(state);
  const { attempts } = validAttempts(state.attempts);
  const topicAttempts = new Map<string, typeof attempts>();
  for (const attempt of attempts) {
    const list = topicAttempts.get(attempt.topic) ?? [];
    list.push(attempt);
    topicAttempts.set(attempt.topic, list);
  }
  const topicCounts = new Map<string, number>();
  for (const activity of deduped) {
    topicCounts.set(activity.topic, (topicCounts.get(activity.topic) ?? 0) + 1);
  }
  const totalValidAttempts = attempts.length;

  interface Scored {
    activity: AdaptiveActivity;
    score: number;
    mode: AdaptiveRecommendation['mode'];
    mastery: AdaptiveRecommendation['mastery'];
    reasons: AdaptiveReason[];
  }
  const scored: Scored[] = [];

  for (const activity of candidates) {
    const list = topicAttempts.get(activity.topic) ?? [];
    const topicSummary = summary.topics.find((topic) => topic.topic === activity.topic);
    const topicAttemptCount = list.length;
    const accuracy = topicSummary?.accuracy ?? 0;
    const recent = list.slice(-6);
    const lastAttempt =
      list.map((attempt) => attempt.timestamp).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ??
      null;
    const daysSincePractice =
      lastAttempt === null
        ? null
        : Math.max(0, Math.floor((safeNowMs - Date.parse(lastAttempt)) / 86_400_000));
    const reasons: AdaptiveReason[] = [];
    let score = 50;
    let mode: AdaptiveRecommendation['mode'] = 'balanced';

    if (totalValidAttempts === 0) {
      score +=
        activity.difficulty === 'foundation' ? 30 : activity.difficulty === 'intermediate' ? 18 : 6;
      score += 4 / Math.max(1, topicCounts.get(activity.topic) ?? 1);
      mode = 'cold-start';
      reasons.push({
        code: 'cold-start',
        explanation:
          'No valid attempt history yet, so the first choice favours a foundation-level activity and broad topic coverage.',
        weight: 30,
      });
    } else {
      if (topicAttemptCount === 0) {
        score += 24;
        mode = 'balanced';
        reasons.push({
          code: 'under-practiced-topic',
          explanation: `Topic “${activity.topic}” has not been practised yet; trying it improves coverage.`,
          weight: 24,
        });
      } else {
        const topicWeight = 14 / Math.sqrt(topicAttemptCount);
        score += topicWeight;
        if (topicAttemptCount <= 1) {
          reasons.push({
            code: 'under-practiced-topic',
            explanation: `Topic “${activity.topic}” has only ${topicAttemptCount} recorded attempt; a little more evidence helps.`,
            weight: round(topicWeight),
          });
        }
      }

      if (recent.length >= 2) {
        const lastTwo = recent.slice(-2);
        const lastTwoWrong = lastTwo.every((attempt) => !attempt.correctness);
        if (lastTwoWrong) {
          const boost = 28;
          score += boost;
          const remediationBias =
            activity.difficulty === 'foundation'
              ? 7
              : activity.difficulty === 'intermediate'
                ? 3
                : -8;
          score += remediationBias;
          mode = 'remediate';
          reasons.push({
            code: 'repeated-incorrect',
            explanation: `The last two attempts in “${activity.topic}” were incorrect; this activity reviews the same skill with a manageable difficulty.`,
            weight: boost + remediationBias,
          });
        }
      }
      if (recent.length >= 3 && recent.slice(-3).every((attempt) => attempt.correctness)) {
        const boost =
          activity.difficulty === 'advanced' ? 18 : activity.difficulty === 'intermediate' ? 8 : -4;
        score += boost;
        if (mode === 'balanced') mode = 'stretch';
        reasons.push({
          code: 'repeated-correct',
          explanation: `The last three attempts in “${activity.topic}” were correct; the schedule shifts weight away from repeating the easiest task toward a stretch activity.`,
          weight: boost,
        });
        if (activity.difficulty === 'foundation') {
          score += 6;
          reasons.push({
            code: 'difficulty-fit',
            explanation:
              'A foundation activity is still kept for consolidation after a correct streak.',
            weight: 6,
          });
        }
      }
      if (recent.length >= 2) {
        const overall = recent.filter((attempt) => attempt.correctness).length / recent.length;
        if (overall < 0.5) {
          score += 8;
          if (activity.difficulty === 'foundation') score += 4;
        } else if (overall >= 0.8) {
          if (activity.difficulty === 'foundation') score -= 3;
          if (activity.difficulty === 'advanced') score += 5;
        }
      }
      if (daysSincePractice !== null && daysSincePractice * 86_400_000 >= inactivityThresholdMs) {
        const boost = 16;
        score += boost;
        if (mode === 'balanced') mode = 'review';
        reasons.push({
          code: 'inactivity-review',
          explanation: `“${activity.topic}” was last practised ${daysSincePractice} days ago, so a review is scheduled.`,
          weight: boost,
        });
      }
      const lastAttemptId = list.at(-1)?.activityId;
      if (lastAttemptId === activity.id) {
        score -= 5;
        reasons.push({
          code: 'spaced-repeat-avoidance',
          explanation:
            'This exact activity was the most recent attempt in the topic, so repetition is slightly down-weighted.',
          weight: -5,
        });
      }
      if (reasons.length === 0) {
        reasons.push({
          code: 'mixed-topic-balance',
          explanation: `Topic “${activity.topic}” has ${topicAttemptCount} attempts at ${Math.round(accuracy * 100)}% accuracy; mixed-topic balance keeps the schedule varied.`,
          weight: round(score - 50),
        });
      }
    }

    // Deterministic mild bonus for activity id order only in final comparator.
    reasons.push({
      code: 'catalog-order-tiebreak',
      explanation:
        'Equal scores are resolved by activity id in ascending order for replayable results.',
      weight: 0,
    });
    scored.push({
      activity,
      score: round(score),
      mode,
      mastery: {
        attempts: topicAttemptCount,
        accuracy,
        lastPracticedAt: lastAttempt,
        daysSincePractice,
      },
      reasons,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.activity.id.localeCompare(b.activity.id));
  const best = scored[0]!;
  return {
    activity: best.activity,
    topic: best.activity.topic,
    score: best.score,
    mode: best.mode,
    mastery: best.mastery,
    reasons: best.reasons,
    deterministic: true,
    algorithm: 'adaptive-score-v1',
  };
}
