import {
  LAB_EXERCISES,
  createEmptyResponse,
  gradeExercise,
  type ExerciseResponse,
  type LabExercise,
} from '@lexion/test-fixtures';

export const PROGRESS_STORAGE_KEY = 'lexion.laboratory.progress.v1';

export interface ExerciseRecord {
  response: ExerciseResponse;
  submitted: boolean;
  hintsShown: number;
}

export interface LabProgress {
  version: 1;
  index: number;
  complete: boolean;
  records: Record<string, ExerciseRecord>;
}

export function createInitialProgress(): LabProgress {
  return { version: 1, index: 0, complete: false, records: {} };
}

export function createEmptyRecord(): ExerciseRecord {
  return { response: createEmptyResponse(), submitted: false, hintsShown: 0 };
}

export function getRecord(progress: LabProgress, exerciseId: string): ExerciseRecord {
  return progress.records[exerciseId] ?? createEmptyRecord();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').slice(0, 64);
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isPlainObject(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string' && key.length <= 64) out[key] = item.slice(0, 2000);
  }
  return out;
}

function sanitizeRecord(exercise: LabExercise, raw: unknown): ExerciseRecord {
  if (!isPlainObject(raw)) return createEmptyRecord();
  const responseRaw = isPlainObject(raw.response) ? raw.response : {};
  const response: ExerciseResponse = {
    choices: stringArray(responseRaw.choices),
    fields: stringRecord(responseRaw.fields),
    order: stringArray(responseRaw.order),
    matches: stringRecord(responseRaw.matches),
  };
  const hintsShownRaw =
    typeof raw.hintsShown === 'number' && Number.isFinite(raw.hintsShown) ? raw.hintsShown : 0;
  return {
    response,
    submitted: raw.submitted === true,
    hintsShown: Math.max(0, Math.min(exercise.hints.length, Math.floor(hintsShownRaw))),
  };
}

/** Loads persisted sandbox progress, falling back to a clean session on any corruption. */
export function loadProgress(
  storage: Pick<Storage, 'getItem'> | null = safeStorage(),
): LabProgress {
  if (!storage) return createInitialProgress();
  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createInitialProgress();
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed) || parsed.version !== 1) return createInitialProgress();
    const rawIndex =
      typeof parsed.index === 'number' && Number.isFinite(parsed.index)
        ? Math.floor(parsed.index)
        : 0;
    const index = Math.max(0, Math.min(LAB_EXERCISES.length - 1, rawIndex));
    const recordsRaw = isPlainObject(parsed.records) ? parsed.records : {};
    const records: Record<string, ExerciseRecord> = {};
    for (const exercise of LAB_EXERCISES) {
      if (exercise.id in recordsRaw)
        records[exercise.id] = sanitizeRecord(exercise, recordsRaw[exercise.id]);
    }
    return { version: 1, index, complete: parsed.complete === true, records };
  } catch {
    return createInitialProgress();
  }
}

export function saveProgress(
  progress: LabProgress,
  storage: Pick<Storage, 'setItem'> | null = safeStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Storage may be unavailable (private mode, quota); the session still works in memory.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export interface ProgressSummary {
  total: number;
  submitted: number;
  correct: number;
  byType: Record<string, { total: number; submitted: number; correct: number }>;
}

export function summarizeProgress(progress: LabProgress): ProgressSummary {
  const summary: ProgressSummary = {
    total: LAB_EXERCISES.length,
    submitted: 0,
    correct: 0,
    byType: {},
  };
  for (const exercise of LAB_EXERCISES) {
    const bucket = (summary.byType[exercise.type] ??= { total: 0, submitted: 0, correct: 0 });
    bucket.total += 1;
    const record = progress.records[exercise.id];
    if (!record?.submitted) continue;
    bucket.submitted += 1;
    summary.submitted += 1;
    if (gradeExercise(exercise, record.response).correct) {
      bucket.correct += 1;
      summary.correct += 1;
    }
  }
  return summary;
}
