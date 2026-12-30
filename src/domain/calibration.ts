/** Pure guided calibration timing, accumulators, and stats. App-only math. */
import type { InputSnapshot, StickPosition } from './input';

export const STICK_REST_MS = 1500;
export const STICK_BOUNDS_MS = 2500;
export const TRIGGER_REST_MS = 1200;
export const TRIGGER_PULL_MS = 1200;

export type CalibrationPhaseId = 'stick-rest' | 'stick-bounds' | 'trigger-rest' | 'trigger-pull';

export interface CalibrationPhase {
  id: CalibrationPhaseId;
  step: 1 | 2 | 3;
  stepTitle: string;
  instruction: string;
  durationMs: number;
}

export const CALIBRATION_PHASES: readonly CalibrationPhase[] = [
  {
    id: 'stick-rest',
    step: 1,
    stepTitle: 'Stick rest',
    instruction: 'Keep both sticks untouched.',
    durationMs: STICK_REST_MS,
  },
  {
    id: 'stick-bounds',
    step: 2,
    stepTitle: 'Stick outer bounds',
    instruction: 'Roll each stick fully around its outer edge.',
    durationMs: STICK_BOUNDS_MS,
  },
  {
    id: 'trigger-rest',
    step: 3,
    stepTitle: 'Trigger rest and full pull',
    instruction: 'Release L2 and R2.',
    durationMs: TRIGGER_REST_MS,
  },
  {
    id: 'trigger-pull',
    step: 3,
    stepTitle: 'Trigger rest and full pull',
    instruction: 'Pull L2 and R2 to full.',
    durationMs: TRIGGER_PULL_MS,
  },
];

export const CALIBRATION_STEP_COUNT = 3;
export const CALIBRATION_TOTAL_MS = CALIBRATION_PHASES.reduce(
  (total, phase) => total + phase.durationMs,
  0,
);

interface StickRestAccumulator {
  sampleCount: number;
  sumX: number;
  sumY: number;
  maxDriftRadius: number;
}

interface StickBoundsAccumulator {
  sampleCount: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  maxReach: number;
}

interface TriggerAccumulator {
  sampleCount: number;
  maxValue: number;
}

export interface CalibrationAccumulator {
  leftRest: StickRestAccumulator;
  rightRest: StickRestAccumulator;
  leftBounds: StickBoundsAccumulator;
  rightBounds: StickBoundsAccumulator;
  leftTriggerRest: TriggerAccumulator;
  rightTriggerRest: TriggerAccumulator;
  leftTriggerPull: TriggerAccumulator;
  rightTriggerPull: TriggerAccumulator;
}

export interface StickCalibrationStats {
  restSampleCount: number;
  centerX: number;
  centerY: number;
  meanDriftRadius: number;
  maxDriftRadius: number;
  suggestedCenterDeadzone: number;
  boundsSampleCount: number;
  minX: number | null;
  maxX: number | null;
  minY: number | null;
  maxY: number | null;
  maxReach: number | null;
}

export interface TriggerCalibrationStats {
  restSampleCount: number;
  pullSampleCount: number;
  restingMax: number;
  fullPullMax: number;
  suggestedMinDeadzone: number;
  fullPullShortfall: number;
}

export interface CalibrationStats {
  leftStick: StickCalibrationStats;
  rightStick: StickCalibrationStats;
  leftTrigger: TriggerCalibrationStats;
  rightTrigger: TriggerCalibrationStats;
}

export function createCalibrationAccumulator(): CalibrationAccumulator {
  const rest = (): StickRestAccumulator => ({
    sampleCount: 0,
    sumX: 0,
    sumY: 0,
    maxDriftRadius: 0,
  });
  const bounds = (): StickBoundsAccumulator => ({
    sampleCount: 0,
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
    maxReach: 0,
  });
  const trigger = (): TriggerAccumulator => ({ sampleCount: 0, maxValue: 0 });
  return {
    leftRest: rest(),
    rightRest: rest(),
    leftBounds: bounds(),
    rightBounds: bounds(),
    leftTriggerRest: trigger(),
    rightTriggerRest: trigger(),
    leftTriggerPull: trigger(),
    rightTriggerPull: trigger(),
  };
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, safeNumber(value)));
}

function clampStick(sample: StickPosition): StickPosition {
  return {
    x: clamp(sample.x, -1, 1),
    y: clamp(sample.y, -1, 1),
  };
}

function addRestSample(accumulator: StickRestAccumulator, raw: StickPosition): StickRestAccumulator {
  const sample = clampStick(raw);
  const radius = Math.hypot(sample.x, sample.y);
  return {
    sampleCount: accumulator.sampleCount + 1,
    sumX: accumulator.sumX + sample.x,
    sumY: accumulator.sumY + sample.y,
    maxDriftRadius: Math.max(accumulator.maxDriftRadius, radius),
  };
}

function addBoundsSample(
  accumulator: StickBoundsAccumulator,
  raw: StickPosition,
): StickBoundsAccumulator {
  const sample = clampStick(raw);
  const radius = Math.hypot(sample.x, sample.y);
  if (accumulator.sampleCount === 0) {
    return {
      sampleCount: 1,
      minX: sample.x,
      maxX: sample.x,
      minY: sample.y,
      maxY: sample.y,
      maxReach: radius,
    };
  }
  return {
    sampleCount: accumulator.sampleCount + 1,
    minX: Math.min(accumulator.minX, sample.x),
    maxX: Math.max(accumulator.maxX, sample.x),
    minY: Math.min(accumulator.minY, sample.y),
    maxY: Math.max(accumulator.maxY, sample.y),
    maxReach: Math.max(accumulator.maxReach, radius),
  };
}

function addTriggerSample(accumulator: TriggerAccumulator, value: number): TriggerAccumulator {
  const clamped = clamp(value, 0, 1);
  return {
    sampleCount: accumulator.sampleCount + 1,
    maxValue: Math.max(accumulator.maxValue, clamped),
  };
}

/** Adds one sample from the current snapshot to the matching phase. Pure. */
export function addCalibrationSample(
  accumulator: CalibrationAccumulator,
  phaseId: CalibrationPhaseId,
  snapshot: InputSnapshot,
): CalibrationAccumulator {
  switch (phaseId) {
    case 'stick-rest':
      return {
        ...accumulator,
        leftRest: addRestSample(accumulator.leftRest, snapshot.leftStick),
        rightRest: addRestSample(accumulator.rightRest, snapshot.rightStick),
      };
    case 'stick-bounds':
      return {
        ...accumulator,
        leftBounds: addBoundsSample(accumulator.leftBounds, snapshot.leftStick),
        rightBounds: addBoundsSample(accumulator.rightBounds, snapshot.rightStick),
      };
    case 'trigger-rest':
      return {
        ...accumulator,
        leftTriggerRest: addTriggerSample(accumulator.leftTriggerRest, snapshot.leftTrigger),
        rightTriggerRest: addTriggerSample(accumulator.rightTriggerRest, snapshot.rightTrigger),
      };
    case 'trigger-pull':
      return {
        ...accumulator,
        leftTriggerPull: addTriggerSample(accumulator.leftTriggerPull, snapshot.leftTrigger),
        rightTriggerPull: addTriggerSample(accumulator.rightTriggerPull, snapshot.rightTrigger),
      };
  }
}

function stickStats(
  rest: StickRestAccumulator,
  bounds: StickBoundsAccumulator,
): StickCalibrationStats {
  const centerX = rest.sampleCount > 0 ? rest.sumX / rest.sampleCount : 0;
  const centerY = rest.sampleCount > 0 ? rest.sumY / rest.sampleCount : 0;
  const meanDriftRadius = Math.hypot(safeNumber(centerX), safeNumber(centerY));
  const maxDriftRadius = safeNumber(rest.maxDriftRadius);
  return {
    restSampleCount: rest.sampleCount,
    centerX: safeNumber(centerX),
    centerY: safeNumber(centerY),
    meanDriftRadius,
    maxDriftRadius,
    suggestedCenterDeadzone: clamp(maxDriftRadius, 0, 1),
    boundsSampleCount: bounds.sampleCount,
    minX: bounds.sampleCount > 0 ? bounds.minX : null,
    maxX: bounds.sampleCount > 0 ? bounds.maxX : null,
    minY: bounds.sampleCount > 0 ? bounds.minY : null,
    maxY: bounds.sampleCount > 0 ? bounds.maxY : null,
    maxReach: bounds.sampleCount > 0 ? safeNumber(bounds.maxReach) : null,
  };
}

function triggerStats(
  rest: TriggerAccumulator,
  pull: TriggerAccumulator,
): TriggerCalibrationStats {
  const restingMax = clamp(rest.maxValue, 0, 1);
  const fullPullMax = clamp(pull.maxValue, 0, 1);
  return {
    restSampleCount: rest.sampleCount,
    pullSampleCount: pull.sampleCount,
    restingMax,
    fullPullMax,
    suggestedMinDeadzone: restingMax,
    fullPullShortfall: clamp(1 - fullPullMax, 0, 1),
  };
}

export function computeCalibrationStats(accumulator: CalibrationAccumulator): CalibrationStats {
  return {
    leftStick: stickStats(accumulator.leftRest, accumulator.leftBounds),
    rightStick: stickStats(accumulator.rightRest, accumulator.rightBounds),
    leftTrigger: triggerStats(accumulator.leftTriggerRest, accumulator.leftTriggerPull),
    rightTrigger: triggerStats(accumulator.rightTriggerRest, accumulator.rightTriggerPull),
  };
}
