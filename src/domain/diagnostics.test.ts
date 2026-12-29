import { describe, expect, it } from 'vitest';
import {
  appendPollSample,
  appendTraceSample,
  computeCircularityStats,
  computePollStats,
  decimateTrace,
  EDGE_THRESHOLD,
  isTraceSample,
  POLL_WINDOW,
  stickRadius,
} from './diagnostics';
import type { PollSample, TracePoint } from './diagnostics';

function circlePoints(count: number, radius: number): TracePoint[] {
  return Array.from({ length: count }, (_, index) => {
    // Offset by half a sector so floating point does not land on a sector boundary.
    const angle = ((index + 0.5) / count) * Math.PI * 2;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  });
}

describe('trace buffer', () => {
  it('ignores samples inside the center deadzone', () => {
    const samples: TracePoint[] = [];
    expect(appendTraceSample(samples, { x: 0.05, y: 0.05 })).toBe(samples);
    expect(isTraceSample({ x: 0.1, y: 0.1 })).toBe(false);
    expect(isTraceSample({ x: 0.05, y: 0.05 })).toBe(false);
  });

  it('appends samples and keeps only the newest points up to the cap', () => {
    let samples: TracePoint[] = [];
    for (let index = 0; index < 5; index += 1) {
      samples = appendTraceSample(samples, { x: 1, y: 0 }, 3);
    }
    expect(samples).toEqual([
      { x: 1, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 0 },
    ]);
    expect(appendTraceSample([], { x: 1, y: 0 }, 0)).toEqual([]);
  });

  it('handles non-finite values as zero radius', () => {
    expect(stickRadius({ x: Number.NaN, y: Number.POSITIVE_INFINITY })).toBe(0);
    expect(isTraceSample({ x: Number.NaN, y: 0 })).toBe(false);
  });

  it('decimates long traces for drawing', () => {
    const points = Array.from({ length: 10 }, (_, index) => ({ x: index / 10, y: 0 }));
    expect(decimateTrace(points, 20)).toEqual(points);
    const reduced = decimateTrace(points, 4);
    expect(reduced).toHaveLength(4);
    expect(reduced[0]).toEqual(points[0]);
    expect(decimateTrace([], 4)).toEqual([]);
  });
});

describe('computeCircularityStats', () => {
  it('returns null metrics for an empty trace', () => {
    const stats = computeCircularityStats([]);
    expect(stats).toEqual({
      sampleCount: 0,
      edgeCount: 0,
      averageErrorPercent: null,
      meanRadius: null,
      minReach: null,
      maxReach: null,
      sectorsCovered: 0,
    });
  });

  it('measures a perfect circle with zero error and full coverage', () => {
    const stats = computeCircularityStats(circlePoints(12, 0.9));
    expect(stats.sampleCount).toBe(12);
    expect(stats.edgeCount).toBe(12);
    expect(stats.averageErrorPercent).toBeCloseTo(0, 6);
    expect(stats.meanRadius).toBeCloseTo(0.9, 6);
    expect(stats.minReach).toBeCloseTo(0.9, 6);
    expect(stats.maxReach).toBeCloseTo(0.9, 6);
    expect(stats.sectorsCovered).toBe(12);
  });

  it('computes the mean relative error over edge samples', () => {
    const stats = computeCircularityStats([
      { x: 0.8, y: 0 },
      { x: 1, y: 0 },
    ]);
    expect(stats.meanRadius).toBeCloseTo(0.9, 6);
    expect(stats.averageErrorPercent).toBeCloseTo(100 / 9, 6);
    expect(stats.minReach).toBeCloseTo(0.8, 6);
    expect(stats.maxReach).toBeCloseTo(1, 6);
  });

  it('includes non-edge samples in reach but not in the error or sectors', () => {
    const stats = computeCircularityStats([
      { x: 0.3, y: 0 },
      { x: 0.7, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
      { x: -1, y: 0 },
    ]);
    expect(stats.sampleCount).toBe(5);
    expect(stats.edgeCount).toBe(4);
    expect(stats.minReach).toBeCloseTo(0.3, 6);
    expect(stats.maxReach).toBeCloseTo(1, 6);
    expect(stats.sectorsCovered).toBe(4);
    const mean = (0.7 + 1 + 1 + 1) / 4;
    const expectedError =
      (Math.abs(0.7 - mean) + 3 * Math.abs(1 - mean)) / mean / 4 * 100;
    expect(stats.averageErrorPercent).toBeCloseTo(expectedError, 6);
  });

  it('counts samples at the edge threshold as edge samples', () => {
    const stats = computeCircularityStats([{ x: EDGE_THRESHOLD, y: 0 }]);
    expect(stats.edgeCount).toBe(1);
    expect(stats.averageErrorPercent).toBe(0);
  });

  it('does not produce NaN for samples only inside the deadzone', () => {
    const stats = computeCircularityStats([{ x: 0.05, y: 0.05 }]);
    expect(stats.sampleCount).toBe(0);
    expect(stats.averageErrorPercent).toBeNull();
    expect(stats.sectorsCovered).toBe(0);
  });
});

describe('polling stats', () => {
  const sample = (sampledAt: number, deviceTimestamp = 0): PollSample => ({
    sampledAt,
    deviceTimestamp,
  });

  it('returns nulls until there are at least two samples', () => {
    expect(computePollStats([])).toMatchObject({ sampleCount: 0, rateHz: null, meanMs: null });
    expect(computePollStats([sample(10)])).toMatchObject({
      sampleCount: 1,
      rateHz: null,
      minMs: null,
      jitterMs: null,
      deviceRateHz: null,
    });
  });

  it('computes rate, interval stats, and jitter for steady samples', () => {
    const samples = [sample(0), sample(16), sample(32), sample(48), sample(64)];
    const stats = computePollStats(samples);
    expect(stats.sampleCount).toBe(5);
    expect(stats.meanMs).toBeCloseTo(16, 6);
    expect(stats.rateHz).toBeCloseTo(62.5, 6);
    expect(stats.minMs).toBeCloseTo(16, 6);
    expect(stats.maxMs).toBeCloseTo(16, 6);
    expect(stats.jitterMs).toBeCloseTo(0, 6);
    expect(stats.deviceRateHz).toBeNull();
  });

  it('computes jitter for irregular intervals', () => {
    const stats = computePollStats([sample(0), sample(10), sample(30)]);
    expect(stats.meanMs).toBeCloseTo(15, 6);
    expect(stats.rateHz).toBeCloseTo(1000 / 15, 6);
    expect(stats.minMs).toBeCloseTo(10, 6);
    expect(stats.maxMs).toBeCloseTo(20, 6);
    expect(stats.jitterMs).toBeCloseTo(5, 6);
  });

  it('derives the device update rate from timestamp changes', () => {
    const samples = [
      sample(0, 0),
      sample(16, 0),
      sample(32, 32),
      sample(48, 32),
      sample(64, 64),
    ];
    expect(computePollStats(samples).deviceRateHz).toBeCloseTo(31.25, 6);
  });

  it('ignores zero or invalid intervals', () => {
    const stats = computePollStats([
      sample(0),
      sample(10),
      sample(Number.NaN),
      sample(10),
    ]);
    expect(stats.meanMs).toBeCloseTo(10, 6);
    expect(stats.rateHz).toBeCloseTo(100, 6);
  });

  it('caps the rolling window', () => {
    let samples: PollSample[] = [];
    for (let index = 0; index < POLL_WINDOW + 5; index += 1) {
      samples = appendPollSample(samples, sample(index * 16, index));
    }
    expect(samples).toHaveLength(POLL_WINDOW);
    expect(samples[0].sampledAt).toBe(5 * 16);
    expect(samples[samples.length - 1].sampledAt).toBe((POLL_WINDOW + 4) * 16);
    expect(appendPollSample(samples, sample(Number.NaN))).toBe(samples);
  });
});
