/** App-only trigger response curves. Nothing here is sent to the controller. */

export const CURVE_KINDS = ['linear', 'aggressive', 'progressive', 'custom'] as const;
export type CurveKind = (typeof CURVE_KINDS)[number];

export const CURVE_KIND_LABELS: Record<CurveKind, string> = {
  linear: 'Linear',
  aggressive: 'Aggressive / hair-trigger',
  progressive: 'Progressive',
  custom: 'Custom',
};

export interface CurvePoint {
  x: number;
  y: number;
}

export type TriggerCurve =
  | { kind: 'linear' }
  | { kind: 'aggressive' }
  | { kind: 'progressive' }
  | { kind: 'custom'; points: CurvePoint[] };

export const MIN_CUSTOM_POINTS = 2;
export const MAX_CUSTOM_POINTS = 8;

export const DEFAULT_CUSTOM_POINTS: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 0.5, y: 0.5 },
  { x: 1, y: 1 },
];

export const LINEAR_CURVE: TriggerCurve = { kind: 'linear' };

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

export function cloneCurve(curve: TriggerCurve): TriggerCurve {
  return curve.kind === 'custom'
    ? { kind: 'custom', points: curve.points.map((point) => ({ ...point })) }
    : { kind: curve.kind };
}

export interface CustomPointIssue {
  index?: number;
  field?: 'x' | 'y';
  message: string;
}

/** Checks the custom point bounds: 2-8 points, fixed ends, increasing X, values 0-1. */
export function validateCustomPoints(points: readonly CurvePoint[]): CustomPointIssue | null {
  if (
    !Array.isArray(points) ||
    points.length < MIN_CUSTOM_POINTS ||
    points.length > MAX_CUSTOM_POINTS
  ) {
    return {
      message: `A custom curve needs between ${MIN_CUSTOM_POINTS} and ${MAX_CUSTOM_POINTS} points.`,
    };
  }
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!Number.isFinite(point.x) || point.x < 0 || point.x > 1) {
      return { index, field: 'x', message: 'X must be a number between 0 and 1.' };
    }
    if (!Number.isFinite(point.y) || point.y < 0 || point.y > 1) {
      return { index, field: 'y', message: 'Y must be a number between 0 and 1.' };
    }
    if (index > 0 && point.x <= points[index - 1].x) {
      return { index, field: 'x', message: 'X values must increase from left to right.' };
    }
  }
  const first = points[0];
  if (first.x !== 0 || first.y !== 0) {
    return { index: 0, message: 'The first point must stay at (0, 0).' };
  }
  const last = points[points.length - 1];
  if (last.x !== 1 || last.y !== 1) {
    return { index: points.length - 1, message: 'The last point must stay at (1, 1).' };
  }
  return null;
}

/** Maps a raw trigger value (0-1) to an app-only output value (0-1). */
export function evaluateCurve(curve: TriggerCurve, input: number): number {
  const x = clamp01(input);
  switch (curve.kind) {
    case 'linear':
      return x;
    case 'aggressive':
      return clamp01(Math.sqrt(x));
    case 'progressive':
      return clamp01(x * x);
    case 'custom': {
      const points = curve.points;
      if (!Array.isArray(points) || points.length < 2) {
        return x;
      }
      if (x <= points[0].x) {
        return clamp01(points[0].y);
      }
      const last = points[points.length - 1];
      if (x >= last.x) {
        return clamp01(last.y);
      }
      for (let index = 1; index < points.length; index += 1) {
        const start = points[index - 1];
        const end = points[index];
        if (x <= end.x) {
          const span = end.x - start.x;
          if (!(span > 0)) {
            return clamp01(end.y);
          }
          const t = (x - start.x) / span;
          return clamp01(start.y + (end.y - start.y) * t);
        }
      }
      return clamp01(last.y);
    }
  }
}

/** Samples a curve for drawing, with `steps + 1` points from x = 0 to x = 1. */
export function sampleCurve(curve: TriggerCurve, steps = 100): CurvePoint[] {
  const count = Math.max(1, Math.floor(steps));
  const points: CurvePoint[] = [];
  for (let index = 0; index <= count; index += 1) {
    const x = index / count;
    points.push({ x, y: evaluateCurve(curve, x) });
  }
  return points;
}

/** Inserts a point in the middle of the widest X gap. Returns the same array when full. */
export function addCustomPoint(points: readonly CurvePoint[]): CurvePoint[] {
  if (points.length >= MAX_CUSTOM_POINTS) {
    return points as CurvePoint[];
  }
  let bestIndex = 0;
  let bestGap = -1;
  for (let index = 1; index < points.length; index += 1) {
    const gap = points[index].x - points[index - 1].x;
    if (gap > bestGap) {
      bestGap = gap;
      bestIndex = index;
    }
  }
  if (bestIndex < 1) {
    return points as CurvePoint[];
  }
  const start = points[bestIndex - 1];
  const end = points[bestIndex];
  const inserted: CurvePoint = {
    x: (start.x + end.x) / 2,
    y: (start.y + end.y) / 2,
  };
  return [...points.slice(0, bestIndex), inserted, ...points.slice(bestIndex)];
}

/** Removes an interior point. Endpoints and the 2-point minimum are kept. */
export function removeCustomPoint(points: readonly CurvePoint[], index: number): CurvePoint[] {
  if (points.length <= MIN_CUSTOM_POINTS || index <= 0 || index >= points.length - 1) {
    return points as CurvePoint[];
  }
  return points.filter((_, pointIndex) => pointIndex !== index);
}

/** Keeps the current custom points when switching between custom and itself. */
export function curveForKind(kind: CurveKind, current: TriggerCurve): TriggerCurve {
  if (kind === 'custom') {
    return current.kind === 'custom'
      ? cloneCurve(current)
      : { kind: 'custom', points: DEFAULT_CUSTOM_POINTS.map((point) => ({ ...point })) };
  }
  return { kind };
}
