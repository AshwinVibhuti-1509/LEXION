import type {
  AutomationAction,
  AutomationErrorCode,
  AutomationEvent,
  ExerciseType,
} from '@lexion/contracts';
import type { OriginAllowlist } from './allowlist';

export interface ChoiceTargetState {
  choiceId: string;
  selected: boolean;
  disabled: boolean;
}

export interface FieldTargetState {
  fieldId: string;
  kind: 'text' | 'select' | 'textarea';
  value: string;
  options: string[];
  disabled: boolean;
}

export interface OrderTargetState {
  availableItemIds: string[];
  selectedItemIds: string[];
}

export interface MatchTargetState {
  leftId: string;
  selectedRightId: string;
  options: string[];
}

export interface QuestionTargets {
  questionId: string;
  selectionMode: 'single' | 'multiple' | 'none';
  choices: ChoiceTargetState[];
  fields: FieldTargetState[];
  order: OrderTargetState | null;
  matches: MatchTargetState[];
  canSubmit: boolean;
}

/** A serialisable view of the exercise currently on screen. */
export interface AdapterSnapshot {
  detected: boolean;
  exerciseId: string | null;
  exerciseType: ExerciseType | null;
  submitted: boolean;
  supported: boolean;
  reason: string | null;
  completePage: boolean;
  questions: QuestionTargets[];
  advance: { next: boolean; previous: boolean };
}

/**
 * Structured adapter contract. The runner validates and drives actions only
 * through this interface, so the same engine can be tested with a fake adapter
 * or attached to the Laboratory DOM adapter.
 */
export interface AutomationAdapter {
  snapshot(): AdapterSnapshot | Promise<AdapterSnapshot>;
  perform(action: AutomationAction, snapshot: AdapterSnapshot): void | Promise<void>;
}

/** Error thrown by adapters (or internally) with a contract error code. */
export class AutomationEngineError extends Error {
  constructor(
    public readonly code: AutomationErrorCode,
    message: string,
    public readonly recoverable = false,
  ) {
    super(message);
    this.name = 'AutomationEngineError';
  }
}

export interface RunAutomationOptions {
  /** Untrusted plan input; validated inside the runner. */
  plan: unknown;
  /** Origin (or URL) of the page that hosts the Laboratory. */
  origin: string;
  allowlist: OriginAllowlist;
  adapter: AutomationAdapter;
  signal?: AbortSignal;
  /** Per-action timeout in milliseconds (clamped to 100..30000). */
  timeoutMs?: number;
  /** Retries per action after a recoverable failure (clamped to 0..LIMITS.maxAutomationRetries). */
  maxRetries?: number;
  /** Runner action ceiling (clamped to 1..LIMITS.maxAutomationActions). */
  maxActions?: number;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /** Injectable sleep used for retry backoff and polling. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  pollIntervalMs?: number;
  onEvent?: (event: AutomationEvent) => void;
}
