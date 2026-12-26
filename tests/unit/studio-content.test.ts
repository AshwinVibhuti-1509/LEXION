import { describe, expect, it } from 'vitest';
import {
  STUDIO_ACTIVITIES,
  STUDIO_ADAPTIVE_CATALOG,
  getStudioActivity,
  validateStudioContent,
} from '../../apps/laboratory/src/lib/studio-content';
import {
  LearningAnalyticsStore,
  recommendNextActivity,
  type LearningStorageLike,
} from '@lexion/learning-analytics';

function memoryStorage(): LearningStorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('Practice Studio original content (M06–M07)', () => {
  it('validates with unique ids and complete original coverage across all six kinds', () => {
    expect(validateStudioContent()).toEqual([]);
    expect(STUDIO_ACTIVITIES.length).toBeGreaterThanOrEqual(12);
    const ids = STUDIO_ACTIVITIES.map((activity) => activity.id);
    expect(new Set(ids).size).toBe(ids.length);
    const counts: Record<string, number> = {};
    for (const activity of STUDIO_ACTIVITIES) {
      counts[activity.kind] = (counts[activity.kind] ?? 0) + 1;
    }
    expect(counts.listening).toBeGreaterThanOrEqual(2);
    expect(counts.transcript).toBeGreaterThanOrEqual(2);
    expect(counts.vocabulary).toBeGreaterThanOrEqual(4);
    expect(counts.grammar).toBeGreaterThanOrEqual(2);
    expect(counts.reading).toBeGreaterThanOrEqual(2);
    expect(counts.mixed).toBeGreaterThanOrEqual(1);
    expect(getStudioActivity('studio-grammar-01')?.topic).toBe('agreement');
    expect(getStudioActivity('missing')).toBeUndefined();
  });

  it('reports deliberate content defects rather than silently accepting them', () => {
    const broken = [
      {
        ...STUDIO_ACTIVITIES[0]!,
        choices: ['Only one'],
        correctIndex: 5,
        hints: [],
      },
      {
        ...STUDIO_ACTIVITIES[2]!,
        transcriptMode: false,
      },
    ];
    const issues = validateStudioContent(broken);
    expect(issues.join('\n')).toMatch(/at least two choices/);
    expect(issues.join('\n')).toMatch(/correctIndex is out of range/);
    expect(issues.join('\n')).toMatch(/missing hints/);
    expect(issues.join('\n')).toMatch(/transcript activity must set transcriptMode/);
    expect(issues.join('\n')).toMatch(/Missing activity kind/);
  });

  it('provides a deterministic adaptive catalogue over the studio content', () => {
    expect(STUDIO_ADAPTIVE_CATALOG.map((item) => item.id)).toEqual(
      STUDIO_ACTIVITIES.map((item) => item.id),
    );
    for (const item of STUDIO_ADAPTIVE_CATALOG) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.skill.length).toBeGreaterThan(0);
    }
    const store = new LearningAnalyticsStore({
      storage: memoryStorage(),
      now: () => new Date('2026-03-10T10:00:00.000Z'),
    });
    store.init();
    const first = recommendNextActivity(STUDIO_ADAPTIVE_CATALOG, store.getSnapshot(), {
      now: '2026-03-10T10:00:00.000Z',
    });
    expect(first.mode).toBe('cold-start');
    expect(first.activity.difficulty).toBe('foundation');
    expect(first.reasons.some((reason) => reason.code === 'cold-start')).toBe(true);
    const replay = recommendNextActivity(STUDIO_ADAPTIVE_CATALOG, store.getSnapshot(), {
      now: '2026-03-10T10:00:00.000Z',
    });
    expect(JSON.stringify(replay)).toBe(JSON.stringify(first));
  });
});
