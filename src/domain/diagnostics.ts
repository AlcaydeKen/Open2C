/** Pure math for the stick circularity and polling-rate analyzers. */
import type { StickPosition } from './input';

export const DEADZONE = 0.15;
export const EDGE_THRESHOLD = 0.7;
export const TRACE_CAP = 5000;
export const POLL_WINDOW = 120;
export const SECTOR_COUNT = 12;
export const MAX_PLOT_POINTS = 1000;

export interface TracePoint {
  x: number;
  y: number;
}

export interface CircularityStats {
  sampleCount: number;
  edgeCount: number;
  averageErrorPercent: number | null;
  meanRadius: number | null;
  minReach: number | null;
  maxReach: number | null;
  sectorsCovered: number;
}

export interface PollSample {
  sampledAt: number;
  deviceTimestamp: number;
}

export interface PollStats {
  sampleCount: number;
  rateHz: number | null;
  meanMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  jitterMs: number | null;
  deviceRateHz: number | null;
}

function safe(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

export function stickRadius(sample: StickPosition): number {
  return Math.hypot(safe(sample.x), safe(sample.y));
}

export function isTraceSample(sample: StickPosition): boolean {
  return stickRadius(sample) >= DEADZONE;
}

/** Adds a sample outside the center deadzone. Keeps at most `cap` points. */
export function appendTraceSample(
  points: TracePoint[],
  sample: StickPosition,
  cap = TRACE_CAP,
): TracePoint[] {
  if (!isTraceSample(sample) || cap < 1) {
    return points;
  }
  const next = points.length >= cap ? points.slice(points.length - cap + 1) : points.slice();
  next.push({ x: safe(sample.x), y: safe(sample.y) });
  return next;
}

/** Reduces a long trace for drawing. Stats must use the full buffer. */
export function decimateTrace(points: readonly TracePoint[], maxPoints = MAX_PLOT_POINTS) {
  if (points.length <= maxPoints) {
    return points.slice();
  }
  const result: TracePoint[] = [];
  const step = points.length / maxPoints;
  for (let index = 0; index < maxPoints; index += 1) {
    result.push(points[Math.floor(index * step)]);
  }
  return result;
}

/**
 * Edge samples have radius >= EDGE_THRESHOLD. R is their mean radius.
 * Average circularity error % = mean(|r - R| / R * 100) over edge samples.
 */
export function computeCircularityStats(points: readonly TracePoint[]): CircularityStats {
  let sampleCount = 0;
  let minReach = Number.POSITIVE_INFINITY;
  let maxReach = 0;
  const edgeRadii: number[] = [];
  const sectors = new Set<number>();

  for (const point of points) {
    const x = safe(point.x);
    const y = safe(point.y);
    const radius = Math.hypot(x, y);
    if (radius < DEADZONE) {
      continue;
    }
    sampleCount += 1;
    minReach = Math.min(minReach, radius);
    maxReach = Math.max(maxReach, radius);
    if (radius >= EDGE_THRESHOLD) {
      edgeRadii.push(radius);
      const angle = Math.atan2(y, x);
      const normalized = (angle + Math.PI * 2) % (Math.PI * 2);
      const sector = Math.min(
        SECTOR_COUNT - 1,
        Math.floor((normalized / (Math.PI * 2)) * SECTOR_COUNT),
      );
      sectors.add(sector);
    }
  }

  const edgeCount = edgeRadii.length;
  const meanRadius =
    edgeCount > 0 ? edgeRadii.reduce((sum, radius) => sum + radius, 0) / edgeCount : null;
  const averageErrorPercent =
    meanRadius !== null && meanRadius > 0
      ? edgeRadii.reduce((sum, radius) => sum + (Math.abs(radius - meanRadius) / meanRadius) * 100, 0) /
        edgeCount
      : null;

  return {
    sampleCount,
    edgeCount,
    averageErrorPercent,
    meanRadius,
    minReach: sampleCount > 0 ? minReach : null,
    maxReach: sampleCount > 0 ? maxReach : null,
    sectorsCovered: sectors.size,
  };
}

/** Adds one poll sample to the rolling window. */
export function appendPollSample(
  samples: PollSample[],
  sample: PollSample,
  window = POLL_WINDOW,
): PollSample[] {
  if (!Number.isFinite(sample.sampledAt) || window < 1) {
    return samples;
  }
  const next = samples.length >= window ? samples.slice(samples.length - window + 1) : samples.slice();
  next.push({ sampledAt: sample.sampledAt, deviceTimestamp: sample.deviceTimestamp });
  return next;
}

export function computePollStats(samples: readonly PollSample[]): PollStats {
  const empty: PollStats = {
    sampleCount: samples.length,
    rateHz: null,
    meanMs: null,
    minMs: null,
    maxMs: null,
    jitterMs: null,
    deviceRateHz: null,
  };
  if (samples.length < 2) {
    return empty;
  }

  const intervals: number[] = [];
  let deviceChanges = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const interval = samples[index].sampledAt - samples[index - 1].sampledAt;
    if (Number.isFinite(interval) && interval > 0) {
      intervals.push(interval);
    }
    if (samples[index].deviceTimestamp !== samples[index - 1].deviceTimestamp) {
      deviceChanges += 1;
    }
  }
  if (intervals.length === 0) {
    return empty;
  }

  const meanMs = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  const minMs = Math.min(...intervals);
  const maxMs = Math.max(...intervals);
  const jitterMs = Math.sqrt(
    intervals.reduce((sum, interval) => sum + (interval - meanMs) ** 2, 0) / intervals.length,
  );
  const elapsedMs = samples[samples.length - 1].sampledAt - samples[0].sampledAt;
  const deviceRateHz =
    deviceChanges > 0 && elapsedMs > 0 ? deviceChanges / (elapsedMs / 1000) : null;

  return {
    sampleCount: samples.length,
    rateHz: meanMs > 0 ? 1000 / meanMs : null,
    meanMs,
    minMs,
    maxMs,
    jitterMs,
    deviceRateHz,
  };
}
