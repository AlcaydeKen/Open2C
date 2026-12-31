import type { InputSnapshot } from './input';
import {
  expandMacroSteps,
  framesToMs,
  stepTargetKey,
  type MacroProfile,
  type MacroStep,
  type StickDirection,
} from './macros';

/** Fixed timing window around each expected step start, in milliseconds. */
export const TRAINER_TOLERANCE_MS = 100;
export const TRAINER_STICK_RADIUS = 0.5;
export const TRAINER_DIRECTION_COS = Math.cos(Math.PI / 8);

const DIRECTION_VECTORS: Record<StickDirection, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  'up-right': { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
  right: { x: 1, y: 0 },
  'down-right': { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  down: { x: 0, y: 1 },
  'down-left': { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  left: { x: -1, y: 0 },
  'up-left': { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
};

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** True when a live snapshot satisfies the step target at this moment. */
export function isStepActiveAt(step: MacroStep, snapshot: InputSnapshot): boolean {
  switch (step.kind) {
    case 'button':
      return Boolean(snapshot.buttons?.[step.button]);
    case 'stick': {
      const position = step.stick === 'left' ? snapshot.leftStick : snapshot.rightStick;
      const x = finite(position?.x ?? 0);
      const y = finite(position?.y ?? 0);
      const radius = Math.hypot(x, y);
      if (radius < TRAINER_STICK_RADIUS) {
        return false;
      }
      const vector = DIRECTION_VECTORS[step.direction];
      return (x * vector.x + y * vector.y) / radius >= TRAINER_DIRECTION_COS;
    }
    case 'trigger': {
      const value = step.trigger === 'left' ? snapshot.leftTrigger : snapshot.rightTrigger;
      const threshold = Math.max(0.05, step.value - 0.15);
      return finite(value) >= threshold;
    }
  }
}

export interface TrainerSample {
  /** Run time in milliseconds from trainer start. */
  timeMs: number;
  snapshot: InputSnapshot;
}

export interface TrainerStepResult {
  index: number;
  step: MacroStep;
  pass: number;
  expectedStartMs: number;
  expectedHoldMs: number;
  matched: boolean;
  actualStartMs: number | null;
  actualEndMs: number | null;
  startDeltaMs: number | null;
  holdDeltaMs: number | null;
  score: number;
}

export type TrainerGrade = 'S' | 'A' | 'B' | 'C' | 'D';

export interface TrainerResult {
  score: number;
  grade: TrainerGrade;
  accuracyPercent: number;
  avgStartErrorMs: number | null;
  matchedSteps: number;
  totalSteps: number;
  steps: TrainerStepResult[];
}

export function trainerGradeForScore(score: number): TrainerGrade {
  if (score >= 95) return 'S';
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 50) return 'C';
  return 'D';
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

interface EdgeSets {
  rising: number[];
  falling: number[];
}

function collectEdges(
  step: MacroStep,
  samples: readonly TrainerSample[],
): EdgeSets {
  const rising: number[] = [];
  const falling: number[] = [];
  let previousActive = false;
  for (const sample of samples) {
    const active = isStepActiveAt(step, sample.snapshot);
    if (active && !previousActive) {
      rising.push(sample.timeMs);
    } else if (!active && previousActive) {
      falling.push(sample.timeMs);
    }
    previousActive = active;
  }
  return { rising, falling };
}

interface EdgeCacheEntry {
  step: MacroStep;
  edges: EdgeSets;
}

/**
 * Scores a run against the expanded macro timeline.
 * Samples are run-relative times in milliseconds.
 */
export function scoreMacroAttempt(
  profile: MacroProfile,
  samples: readonly TrainerSample[],
  options: { runEndMs?: number } = {},
): TrainerResult {
  const expanded = expandMacroSteps(profile);
  const validSamples = samples
    .filter((sample) => Number.isFinite(sample.timeMs) && sample.snapshot)
    .slice()
    .sort((left, right) => left.timeMs - right.timeMs);
  const lastSampleMs = validSamples.length > 0 ? validSamples[validSamples.length - 1].timeMs : 0;
  const runEndMs =
    options.runEndMs !== undefined && Number.isFinite(options.runEndMs)
      ? Math.max(lastSampleMs, options.runEndMs)
      : lastSampleMs;

  const edgeCache = new Map<string, EdgeCacheEntry>();

  const results: TrainerStepResult[] = expanded.map((expandedStep, index) => {
    const key = stepTargetKey(expandedStep.step);
    let cached = edgeCache.get(key);
    if (!cached) {
      cached = { step: expandedStep.step, edges: collectEdges(expandedStep.step, validSamples) };
      edgeCache.set(key, cached);
    }
    const expectedStartMs = expandedStep.startMs;
    const expectedHoldMs = Math.max(framesToMs(expandedStep.durationFrames), framesToMs(1));
    const windowStart = expectedStartMs - TRAINER_TOLERANCE_MS;
    const windowEnd = expectedStartMs + TRAINER_TOLERANCE_MS;

    const rise = cached.edges.rising.find((time) => time >= windowStart && time <= windowEnd);
    if (rise === undefined) {
      return {
        index,
        step: expandedStep.step,
        pass: expandedStep.pass,
        expectedStartMs,
        expectedHoldMs,
        matched: false,
        actualStartMs: null,
        actualEndMs: null,
        startDeltaMs: null,
        holdDeltaMs: null,
        score: 0,
      };
    }

    const fall = cached.edges.falling.find((time) => time > rise);
    const actualEndMs = fall !== undefined ? fall : runEndMs;
    const measuredHoldMs = Math.max(0, actualEndMs - rise);
    const startDeltaMs = rise - expectedStartMs;
    const holdDeltaMs = measuredHoldMs - expectedHoldMs;
    const score = clampScore(
      100 -
        70 * (Math.abs(startDeltaMs) / TRAINER_TOLERANCE_MS) -
        30 * (Math.abs(holdDeltaMs) / expectedHoldMs),
    );

    return {
      index,
      step: expandedStep.step,
      pass: expandedStep.pass,
      expectedStartMs,
      expectedHoldMs,
      matched: true,
      actualStartMs: rise,
      actualEndMs,
      startDeltaMs,
      holdDeltaMs,
      score,
    };
  });

  const totalSteps = results.length;
  const matched = results.filter((result) => result.matched);
  const matchedSteps = matched.length;
  const score =
    totalSteps > 0
      ? clampScore(results.reduce((sum, result) => sum + result.score, 0) / totalSteps)
      : 0;
  const avgStartErrorMs =
    matchedSteps > 0
      ? Math.round(
          (matched.reduce((sum, result) => sum + Math.abs(result.startDeltaMs ?? 0), 0) /
            matchedSteps) *
            10,
        ) / 10
      : null;

  return {
    score,
    grade: trainerGradeForScore(score),
    accuracyPercent: totalSteps > 0 ? Math.round((matchedSteps / totalSteps) * 100) : 0,
    avgStartErrorMs,
    matchedSteps,
    totalSteps,
    steps: results,
  };
}
