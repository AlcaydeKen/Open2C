import { describe, expect, it } from 'vitest';
import {
  addCalibrationSample,
  CALIBRATION_PHASES,
  CALIBRATION_STEP_COUNT,
  CALIBRATION_TOTAL_MS,
  computeCalibrationStats,
  createCalibrationAccumulator,
  STICK_BOUNDS_MS,
  STICK_REST_MS,
  TRIGGER_PULL_MS,
  TRIGGER_REST_MS,
} from './calibration';
import { createEmptySnapshot, type InputSnapshot } from './input';

function makeSnapshot(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    ...createEmptySnapshot(),
    connected: true,
    leftStick: { x: 0, y: 0 },
    rightStick: { x: 0, y: 0 },
    leftTrigger: 0,
    rightTrigger: 0,
    ...overrides,
  };
}

describe('calibration timing', () => {
  it('defines three steps with four timed phases and the specified durations', () => {
    expect(CALIBRATION_STEP_COUNT).toBe(3);
    expect(CALIBRATION_PHASES.map((phase) => phase.id)).toEqual([
      'stick-rest',
      'stick-bounds',
      'trigger-rest',
      'trigger-pull',
    ]);
    expect(CALIBRATION_PHASES[0].durationMs).toBe(STICK_REST_MS);
    expect(CALIBRATION_PHASES[1].durationMs).toBe(STICK_BOUNDS_MS);
    expect(CALIBRATION_PHASES[2].durationMs).toBe(TRIGGER_REST_MS);
    expect(CALIBRATION_PHASES[3].durationMs).toBe(TRIGGER_PULL_MS);
    expect(STICK_REST_MS).toBe(1500);
    expect(STICK_BOUNDS_MS).toBe(2500);
    expect(TRIGGER_REST_MS).toBe(1200);
    expect(TRIGGER_PULL_MS).toBe(1200);
    expect(CALIBRATION_PHASES[2].step).toBe(3);
    expect(CALIBRATION_PHASES[3].step).toBe(3);
    expect(CALIBRATION_TOTAL_MS).toBe(6400);
  });
});

describe('calibration accumulators and stats', () => {
  it('returns safe zeros and null bounds when empty', () => {
    const stats = computeCalibrationStats(createCalibrationAccumulator());

    expect(stats.leftStick).toEqual({
      restSampleCount: 0,
      centerX: 0,
      centerY: 0,
      meanDriftRadius: 0,
      maxDriftRadius: 0,
      suggestedCenterDeadzone: 0,
      boundsSampleCount: 0,
      minX: null,
      maxX: null,
      minY: null,
      maxY: null,
      maxReach: null,
    });
    expect(stats.leftTrigger).toEqual({
      restSampleCount: 0,
      pullSampleCount: 0,
      restingMax: 0,
      fullPullMax: 0,
      suggestedMinDeadzone: 0,
      fullPullShortfall: 1,
    });
  });

  it('computes rest center drift and max drift radius per stick', () => {
    let acc = createCalibrationAccumulator();
    acc = addCalibrationSample(
      acc,
      'stick-rest',
      makeSnapshot({ leftStick: { x: 0.04, y: 0.03 }, rightStick: { x: -0.1, y: 0.02 } }),
    );
    acc = addCalibrationSample(
      acc,
      'stick-rest',
      makeSnapshot({ leftStick: { x: 0.08, y: 0.03 }, rightStick: { x: -0.02, y: 0.02 } }),
    );

    const stats = computeCalibrationStats(acc);
    expect(stats.leftStick.restSampleCount).toBe(2);
    expect(stats.leftStick.centerX).toBeCloseTo(0.06);
    expect(stats.leftStick.centerY).toBeCloseTo(0.03);
    expect(stats.leftStick.meanDriftRadius).toBeCloseTo(Math.hypot(0.06, 0.03));
    expect(stats.leftStick.maxDriftRadius).toBeCloseTo(Math.hypot(0.08, 0.03));
    expect(stats.leftStick.suggestedCenterDeadzone).toBeCloseTo(Math.hypot(0.08, 0.03));
    expect(stats.rightStick.centerX).toBeCloseTo(-0.06);
  });

  it('computes outer bounds and max reach per stick', () => {
    let acc = createCalibrationAccumulator();
    for (const sample of [
      { x: 0.9, y: 0 },
      { x: 0, y: -0.8 },
      { x: -0.7, y: 0.6 },
    ]) {
      acc = addCalibrationSample(
        acc,
        'stick-bounds',
        makeSnapshot({ leftStick: sample, rightStick: { x: 0, y: 0 } }),
      );
    }

    const stats = computeCalibrationStats(acc);
    expect(stats.leftStick.boundsSampleCount).toBe(3);
    expect(stats.leftStick.minX).toBeCloseTo(-0.7);
    expect(stats.leftStick.maxX).toBeCloseTo(0.9);
    expect(stats.leftStick.minY).toBeCloseTo(-0.8);
    expect(stats.leftStick.maxY).toBeCloseTo(0.6);
    expect(stats.leftStick.maxReach).toBeCloseTo(Math.hypot(0.7, 0.6));
    expect(stats.rightStick.minX).toBe(0);
    expect(stats.rightStick.maxReach).toBe(0);
  });

  it('computes trigger rest max, full pull max, deadzone, and shortfall', () => {
    let acc = createCalibrationAccumulator();
    acc = addCalibrationSample(
      acc,
      'trigger-rest',
      makeSnapshot({ leftTrigger: 0.04, rightTrigger: 0.08 }),
    );
    acc = addCalibrationSample(
      acc,
      'trigger-rest',
      makeSnapshot({ leftTrigger: 0.06, rightTrigger: 0.05 }),
    );
    acc = addCalibrationSample(
      acc,
      'trigger-pull',
      makeSnapshot({ leftTrigger: 0.97, rightTrigger: 0.9 }),
    );
    acc = addCalibrationSample(
      acc,
      'trigger-pull',
      makeSnapshot({ leftTrigger: 0.95, rightTrigger: 0.92 }),
    );

    const stats = computeCalibrationStats(acc);
    expect(stats.leftTrigger.restSampleCount).toBe(2);
    expect(stats.leftTrigger.pullSampleCount).toBe(2);
    expect(stats.leftTrigger.restingMax).toBeCloseTo(0.06);
    expect(stats.leftTrigger.fullPullMax).toBeCloseTo(0.97);
    expect(stats.leftTrigger.suggestedMinDeadzone).toBeCloseTo(0.06);
    expect(stats.leftTrigger.fullPullShortfall).toBeCloseTo(0.03);
    expect(stats.rightTrigger.suggestedMinDeadzone).toBeCloseTo(0.08);
    expect(stats.rightTrigger.fullPullShortfall).toBeCloseTo(0.08);
  });

  it('handles non-finite and out-of-range inputs without NaN or Infinity', () => {
    let acc = createCalibrationAccumulator();
    acc = addCalibrationSample(
      acc,
      'stick-rest',
      makeSnapshot({
        leftStick: { x: Number.NaN, y: Number.POSITIVE_INFINITY },
        rightStick: { x: -5, y: 5 },
      }),
    );
    acc = addCalibrationSample(
      acc,
      'stick-bounds',
      makeSnapshot({
        leftStick: { x: Number.NaN, y: 2 },
        rightStick: { x: -2, y: 0 },
      }),
    );
    acc = addCalibrationSample(
      acc,
      'trigger-rest',
      makeSnapshot({ leftTrigger: Number.NaN, rightTrigger: 4 }),
    );
    acc = addCalibrationSample(
      acc,
      'trigger-pull',
      makeSnapshot({ leftTrigger: -1, rightTrigger: Number.POSITIVE_INFINITY }),
    );

    const stats = computeCalibrationStats(acc);
    const numbers = [
      stats.leftStick.centerX,
      stats.leftStick.centerY,
      stats.leftStick.meanDriftRadius,
      stats.leftStick.maxDriftRadius,
      stats.leftStick.suggestedCenterDeadzone,
      stats.leftStick.maxX,
      stats.leftStick.maxY,
      stats.leftStick.maxReach,
      stats.leftTrigger.restingMax,
      stats.leftTrigger.fullPullMax,
      stats.leftTrigger.suggestedMinDeadzone,
      stats.leftTrigger.fullPullShortfall,
      stats.rightTrigger.restingMax,
      stats.rightTrigger.fullPullMax,
      stats.rightTrigger.fullPullShortfall,
    ];
    expect(numbers.every((value) => typeof value === 'number' && Number.isFinite(value))).toBe(
      true,
    );
    expect(stats.leftStick.centerX).toBe(0);
    expect(stats.leftStick.centerY).toBe(0);
    expect(stats.leftStick.maxY).toBe(1);
    expect(stats.leftStick.suggestedCenterDeadzone).toBeLessThanOrEqual(1);
    expect(stats.rightTrigger.restingMax).toBe(1);
    expect(stats.rightTrigger.fullPullMax).toBe(0);
    expect(stats.rightTrigger.fullPullShortfall).toBe(1);
  });
});
