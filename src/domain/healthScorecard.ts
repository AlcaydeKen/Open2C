/** Pure math for the 15-second universal controller health scorecard. App-only estimate. */
import type { CapabilityTier } from '../device/drivers/types';
import { EDGE_THRESHOLD, SECTOR_COUNT } from './diagnostics';
import type { InputSnapshot, StickPosition } from './input';

export const HEALTH_TOTAL_MS = 15000;
export const HEALTH_MAX_SAMPLES_PER_PHASE = 1200;
export const HEALTH_DRIFT_REST_SAMPLES = 10;
export const HEALTH_DEADZONE_ARM_RADIUS = 0.02;
export const HEALTH_DEADZONE_AXIS_THRESHOLD = 0.02;
export const HEALTH_DEADZONE_MIN_MEAN = 0.005;
export const HEALTH_CIRCULARITY_MIN_EDGE_SAMPLES = 30;
export const HEALTH_CIRCULARITY_MIN_SECTORS = 6;
export const HEALTH_TRIGGER_MIN_SAMPLES = 10;
export const HEALTH_TRIGGER_REST_MEAN_LIMIT = 0.10;

export type HealthPhaseId = 'rest' | 'deadzone' | 'outer-ring' | 'triggers';

export interface HealthPhase {
  id: HealthPhaseId;
  title: string;
  instruction: string;
  startMs: number;
  endMs: number;
  durationMs: number;
}

export const HEALTH_PHASES: readonly HealthPhase[] = [
  {
    id: 'rest',
    title: 'Rest',
    instruction: 'Keep hands off both sticks and triggers.',
    startMs: 0,
    endMs: 2500,
    durationMs: 2500,
  },
  {
    id: 'deadzone',
    title: 'Deadzone sweep',
    instruction:
      'Move both sticks slowly out to each edge and back to center: left, right, up, down.',
    startMs: 2500,
    endMs: 8500,
    durationMs: 6000,
  },
  {
    id: 'outer-ring',
    title: 'Outer ring',
    instruction: 'Rotate both sticks around the outer edge.',
    startMs: 8500,
    endMs: 12500,
    durationMs: 4000,
  },
  {
    id: 'triggers',
    title: 'Triggers at rest',
    instruction: 'Release both triggers and keep them released.',
    startMs: 12500,
    endMs: 15000,
    durationMs: 2500,
  },
];

export interface StickPairSample {
  left: StickPosition;
  right: StickPosition;
}

export interface TriggerPairSample {
  left: number;
  right: number;
}

export interface HealthRunSamples {
  rest: StickPairSample[];
  deadzone: StickPairSample[];
  outer: StickPairSample[];
  triggers: TriggerPairSample[];
}

export function createHealthSamples(): HealthRunSamples {
  return { rest: [], deadzone: [], outer: [], triggers: [] };
}

function finiteNumber(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function finitePosition(value: StickPosition | null | undefined): StickPosition {
  return {
    x: finiteNumber(value?.x ?? 0),
    y: finiteNumber(value?.y ?? 0),
  };
}

/** Returns the active phase for an elapsed run time, or null after 15 seconds. */
export function healthPhaseAt(elapsedMs: number): HealthPhase | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs >= HEALTH_TOTAL_MS) {
    return null;
  }
  return (
    HEALTH_PHASES.find((phase) => elapsedMs >= phase.startMs && elapsedMs < phase.endMs) ?? null
  );
}

function appendCapped<T>(items: readonly T[], item: T): T[] {
  if (items.length >= HEALTH_MAX_SAMPLES_PER_PHASE) {
    return [...items.slice(items.length - HEALTH_MAX_SAMPLES_PER_PHASE + 1), item];
  }
  return [...items, item];
}

/** Adds one input snapshot to the bucket for the active phase. Pure. */
export function appendHealthSample(
  samples: HealthRunSamples,
  phaseId: HealthPhaseId,
  snapshot: InputSnapshot,
): HealthRunSamples {
  if (phaseId === 'triggers') {
    return {
      ...samples,
      triggers: appendCapped(samples.triggers, {
        left: finiteNumber(snapshot.leftTrigger),
        right: finiteNumber(snapshot.rightTrigger),
      }),
    };
  }
  const pair: StickPairSample = {
    left: finitePosition(snapshot.leftStick),
    right: finitePosition(snapshot.rightStick),
  };
  if (phaseId === 'rest') {
    return { ...samples, rest: appendCapped(samples.rest, pair) };
  }
  if (phaseId === 'deadzone') {
    return { ...samples, deadzone: appendCapped(samples.deadzone, pair) };
  }
  return { ...samples, outer: appendCapped(samples.outer, pair) };
}

export type HealthMetricId = 'drift' | 'deadzone' | 'circularity' | 'trigger-noise';
export type HealthMetricStatus = 'measured' | 'not-measured' | 'invalid';
export type HealthGrade = 'A' | 'B' | 'C' | 'D';

export const HEALTH_METRIC_WEIGHTS: Record<HealthMetricId, number> = {
  drift: 0.3,
  deadzone: 0.2,
  circularity: 0.3,
  'trigger-noise': 0.2,
};

export const HEALTH_GRADE_LABELS: Record<HealthGrade, string> = {
  A: 'Excellent',
  B: 'Good',
  C: 'Fair',
  D: 'Needs attention',
};

export interface HealthMetric {
  id: HealthMetricId;
  label: string;
  status: HealthMetricStatus;
  value: number | null;
  unit: 'radius' | '%' | 'range';
  score: number | null;
  sampleCount: number;
  weight: number;
  note: string | null;
  details?: Record<string, number | null>;
}

export interface HealthOverall {
  score: number | null;
  grade: HealthGrade | null;
  gradeLabel: string;
  incomplete: boolean;
  partial: boolean;
}

export interface HealthEvaluation {
  metrics: HealthMetric[];
  overall: HealthOverall;
}

export function driftScore(radius: number): number {
  if (!Number.isFinite(radius)) return 0;
  if (radius <= 0.02) return 100;
  if (radius <= 0.05) return 80;
  if (radius <= 0.1) return 50;
  return 0;
}

export function deadzoneAsymmetryScore(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  if (percent <= 15) return 100;
  if (percent <= 30) return 80;
  if (percent <= 50) return 50;
  return 0;
}

export function circularityScore(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  if (percent <= 5) return 100;
  if (percent <= 10) return 80;
  if (percent <= 20) return 50;
  return 0;
}

export function triggerNoiseScore(range: number): number {
  if (!Number.isFinite(range)) return 0;
  if (range <= 0.01) return 100;
  if (range <= 0.03) return 80;
  if (range <= 0.06) return 50;
  return 0;
}

export function healthGradeForScore(score: number): HealthGrade {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  return 'D';
}

function stickRadius(position: StickPosition): number {
  return Math.hypot(finiteNumber(position.x), finiteNumber(position.y));
}

function evaluateDrift(samples: readonly StickPairSample[]): HealthMetric {
  const sampleCount = samples.length;
  const base = {
    id: 'drift' as const,
    label: 'Resting stick drift',
    unit: 'radius' as const,
    weight: HEALTH_METRIC_WEIGHTS.drift,
  };
  if (sampleCount < HEALTH_DRIFT_REST_SAMPLES) {
    return {
      ...base,
      status: 'not-measured',
      value: null,
      score: null,
      sampleCount,
      note: 'Keep hands off both sticks during the rest phase.',
    };
  }
  let leftPeak = 0;
  let rightPeak = 0;
  for (const sample of samples) {
    leftPeak = Math.max(leftPeak, stickRadius(sample.left));
    rightPeak = Math.max(rightPeak, stickRadius(sample.right));
  }
  const value = finiteNumber(Math.max(leftPeak, rightPeak));
  return {
    ...base,
    status: 'measured',
    value,
    score: driftScore(value),
    sampleCount,
    note: null,
    details: { leftPeak, rightPeak },
  };
}

type AxisDirection = '+X' | '-X' | '+Y' | '-Y';
const AXIS_DIRECTIONS: readonly AxisDirection[] = ['+X', '-X', '+Y', '-Y'];

function axialDeadzones(samples: readonly StickPairSample[], side: 'left' | 'right') {
  const result: Record<AxisDirection, number | null> = {
    '+X': null,
    '-X': null,
    '+Y': null,
    '-Y': null,
  };
  const armed: Record<AxisDirection, boolean> = {
    '+X': false,
    '-X': false,
    '+Y': false,
    '-Y': false,
  };
  for (const sample of samples) {
    const position = finitePosition(sample[side]);
    const x = position.x;
    const y = position.y;
    const radius = Math.hypot(x, y);
    if (radius < HEALTH_DEADZONE_ARM_RADIUS) {
      for (const direction of AXIS_DIRECTIONS) {
        if (result[direction] === null) {
          armed[direction] = true;
        }
      }
      continue;
    }
    const dominanceX = Math.abs(x) >= Math.abs(y);
    const dominanceY = Math.abs(y) >= Math.abs(x);
    const conditions: Record<AxisDirection, boolean> = {
      '+X': x >= HEALTH_DEADZONE_AXIS_THRESHOLD && dominanceX,
      '-X': x <= -HEALTH_DEADZONE_AXIS_THRESHOLD && dominanceX,
      '+Y': y >= HEALTH_DEADZONE_AXIS_THRESHOLD && dominanceY,
      '-Y': y <= -HEALTH_DEADZONE_AXIS_THRESHOLD && dominanceY,
    };
    for (const direction of AXIS_DIRECTIONS) {
      if (armed[direction] && result[direction] === null && conditions[direction]) {
        result[direction] = radius;
        armed[direction] = false;
      }
    }
  }
  return result;
}

function asymmetryOf(deadzones: Record<AxisDirection, number | null>): number | null {
  const values = AXIS_DIRECTIONS.map((direction) => deadzones[direction]);
  if (values.some((value) => value === null)) {
    return null;
  }
  const finite = values as number[];
  const mean = finite.reduce((sum, value) => sum + value, 0) / finite.length;
  if (!Number.isFinite(mean) || mean < HEALTH_DEADZONE_MIN_MEAN) {
    return null;
  }
  const max = Math.max(...finite);
  const min = Math.min(...finite);
  const asymmetry = ((max - min) / mean) * 100;
  return Number.isFinite(asymmetry) ? asymmetry : null;
}

function evaluateDeadzone(samples: readonly StickPairSample[]): HealthMetric {
  const sampleCount = samples.length;
  const base = {
    id: 'deadzone' as const,
    label: 'Axial deadzone asymmetry',
    unit: '%' as const,
    weight: HEALTH_METRIC_WEIGHTS.deadzone,
  };
  if (sampleCount === 0) {
    return {
      ...base,
      status: 'not-measured',
      value: null,
      score: null,
      sampleCount,
      note: 'Move both sticks out to every edge: left, right, up, down.',
    };
  }
  const leftDeadzones = axialDeadzones(samples, 'left');
  const rightDeadzones = axialDeadzones(samples, 'right');
  const leftMissing = AXIS_DIRECTIONS.some((direction) => leftDeadzones[direction] === null);
  const rightMissing = AXIS_DIRECTIONS.some((direction) => rightDeadzones[direction] === null);
  if (leftMissing || rightMissing) {
    return {
      ...base,
      status: 'not-measured',
      value: null,
      score: null,
      sampleCount,
      note: 'Move both sticks out to every edge: left, right, up, down.',
      details: {
        leftMissingDirections: AXIS_DIRECTIONS.filter((d) => leftDeadzones[d] === null).length,
        rightMissingDirections: AXIS_DIRECTIONS.filter((d) => rightDeadzones[d] === null).length,
      },
    };
  }
  const leftAsymmetry = asymmetryOf(leftDeadzones);
  const rightAsymmetry = asymmetryOf(rightDeadzones);
  if (leftAsymmetry === null || rightAsymmetry === null) {
    return {
      ...base,
      status: 'invalid',
      value: null,
      score: null,
      sampleCount,
      note: 'Deadzone radii were too small to measure. Move the sticks farther from center.',
      details: { leftAsymmetry, rightAsymmetry },
    };
  }
  const value = finiteNumber(Math.max(leftAsymmetry, rightAsymmetry));
  return {
    ...base,
    status: 'measured',
    value,
    score: deadzoneAsymmetryScore(value),
    sampleCount,
    note: null,
    details: {
      leftAsymmetry,
      rightAsymmetry,
      leftDeadzoneX: leftDeadzones['+X'],
      rightDeadzoneY: rightDeadzones['+Y'],
    },
  };
}

function evaluateCircularity(samples: readonly StickPairSample[]): HealthMetric {
  const base = {
    id: 'circularity' as const,
    label: 'Outer-ring circularity',
    unit: '%' as const,
    weight: HEALTH_METRIC_WEIGHTS.circularity,
  };
  const edgeRadii: number[] = [];
  const sectors = new Set<number>();
  for (const sample of samples) {
    for (const side of ['left', 'right'] as const) {
      const position = finitePosition(sample[side]);
      const radius = Math.hypot(position.x, position.y);
      if (radius < EDGE_THRESHOLD) {
        continue;
      }
      edgeRadii.push(radius);
      const angle = Math.atan2(position.y, position.x);
      const normalized = (angle + Math.PI * 2) % (Math.PI * 2);
      const sector = Math.min(
        SECTOR_COUNT - 1,
        Math.floor((normalized / (Math.PI * 2)) * SECTOR_COUNT),
      );
      sectors.add(sector);
    }
  }
  const sampleCount = samples.length;
  if (
    edgeRadii.length < HEALTH_CIRCULARITY_MIN_EDGE_SAMPLES ||
    sectors.size < HEALTH_CIRCULARITY_MIN_SECTORS
  ) {
    return {
      ...base,
      status: 'not-measured',
      value: null,
      score: null,
      sampleCount,
      note: 'Rotate both sticks around the outer edge.',
      details: { edgeSamples: edgeRadii.length, sectorsCovered: sectors.size },
    };
  }
  const meanRadius = edgeRadii.reduce((sum, radius) => sum + radius, 0) / edgeRadii.length;
  if (!Number.isFinite(meanRadius) || meanRadius <= 0) {
    return {
      ...base,
      status: 'invalid',
      value: null,
      score: null,
      sampleCount,
      note: 'Outer-ring radius was not valid.',
      details: { edgeSamples: edgeRadii.length, sectorsCovered: sectors.size },
    };
  }
  const errorPercent =
    edgeRadii.reduce((sum, radius) => sum + (Math.abs(radius - meanRadius) / meanRadius) * 100, 0) /
    edgeRadii.length;
  const value = finiteNumber(errorPercent);
  return {
    ...base,
    status: 'measured',
    value,
    score: circularityScore(value),
    sampleCount,
    note: null,
    details: {
      edgeSamples: edgeRadii.length,
      sectorsCovered: sectors.size,
      meanRadius: finiteNumber(meanRadius),
    },
  };
}

function triggerRange(values: readonly number[]): { range: number; mean: number } {
  const finite = values.map(finiteNumber);
  if (finite.length === 0) {
    return { range: 0, mean: 0 };
  }
  let min = finite[0];
  let max = finite[0];
  let sum = 0;
  for (const value of finite) {
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
  }
  return {
    range: finiteNumber(max - min),
    mean: finiteNumber(sum / finite.length),
  };
}

function evaluateTriggerNoise(samples: readonly TriggerPairSample[]): HealthMetric {
  const sampleCount = samples.length;
  const base = {
    id: 'trigger-noise' as const,
    label: 'Trigger noise floor',
    unit: 'range' as const,
    weight: HEALTH_METRIC_WEIGHTS['trigger-noise'],
  };
  if (sampleCount < HEALTH_TRIGGER_MIN_SAMPLES) {
    return {
      ...base,
      status: 'not-measured',
      value: null,
      score: null,
      sampleCount,
      note: 'Keep both triggers released during the trigger phase.',
    };
  }
  const left = triggerRange(samples.map((sample) => sample.left));
  const right = triggerRange(samples.map((sample) => sample.right));
  const value = finiteNumber(Math.max(left.range, right.range));
  if (
    left.mean > HEALTH_TRIGGER_REST_MEAN_LIMIT ||
    right.mean > HEALTH_TRIGGER_REST_MEAN_LIMIT
  ) {
    return {
      ...base,
      status: 'invalid',
      value,
      score: null,
      sampleCount,
      note: 'Keep triggers released and re-run.',
      details: {
        leftRange: left.range,
        rightRange: right.range,
        leftMean: left.mean,
        rightMean: right.mean,
      },
    };
  }
  return {
    ...base,
    status: 'measured',
    value,
    score: triggerNoiseScore(value),
    sampleCount,
    note: null,
    details: {
      leftRange: left.range,
      rightRange: right.range,
      leftMean: left.mean,
      rightMean: right.mean,
    },
  };
}

export function evaluateHealth(samples: HealthRunSamples): HealthEvaluation {
  const metrics: HealthMetric[] = [
    evaluateDrift(samples.rest),
    evaluateDeadzone(samples.deadzone),
    evaluateCircularity(samples.outer),
    evaluateTriggerNoise(samples.triggers),
  ];

  const measured = metrics.filter(
    (metric) => metric.status === 'measured' && metric.score !== null,
  );
  const partial = metrics.some((metric) => metric.status !== 'measured');

  if (measured.length < 2) {
    return {
      metrics,
      overall: {
        score: null,
        grade: null,
        gradeLabel: 'Incomplete — no grade',
        incomplete: true,
        partial,
      },
    };
  }

  const weightSum = measured.reduce((sum, metric) => sum + metric.weight, 0);
  if (!Number.isFinite(weightSum) || weightSum <= 0) {
    return {
      metrics,
      overall: {
        score: null,
        grade: null,
        gradeLabel: 'Incomplete — no grade',
        incomplete: true,
        partial,
      },
    };
  }
  const weighted =
    measured.reduce((sum, metric) => sum + (metric.score ?? 0) * metric.weight, 0) / weightSum;
  const score = Math.max(0, Math.min(100, Math.round(finiteNumber(weighted))));
  const grade = healthGradeForScore(score);

  return {
    metrics,
    overall: {
      score,
      grade,
      gradeLabel: HEALTH_GRADE_LABELS[grade],
      incomplete: false,
      partial,
    },
  };
}

export interface HealthReport {
  format: 'open2c-health';
  version: 1;
  generatedAt: string;
  controller: {
    name: string;
    id: string | null;
  };
  driverId: string | null;
  capabilityTier: CapabilityTier | null;
  overall: HealthOverall;
  metrics: HealthMetric[];
  notes: string[];
}

export interface HealthReportOptions {
  controllerName?: string | null;
  controllerId?: string | null;
  driverId?: string | null;
  capabilityTier?: CapabilityTier | null;
  generatedAt?: string;
}

export function buildHealthReport(
  samples: HealthRunSamples,
  options: HealthReportOptions = {},
): HealthReport {
  const { metrics, overall } = evaluateHealth(samples);
  const notes: string[] = [];
  if (overall.partial) {
    notes.push('Partial run: one or more checks are missing, invalid, or not measured.');
  }
  for (const metric of metrics) {
    if (metric.status !== 'measured' && metric.note) {
      notes.push(`${metric.label}: ${metric.note}`);
    }
  }
  notes.push('App-only estimate. This does not change your controller.');
  return {
    format: 'open2c-health',
    version: 1,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    controller: {
      name: options.controllerName?.trim() || 'Unknown controller',
      id: options.controllerId ?? null,
    },
    driverId: options.driverId ?? null,
    capabilityTier: options.capabilityTier ?? null,
    overall,
    metrics,
    notes,
  };
}
