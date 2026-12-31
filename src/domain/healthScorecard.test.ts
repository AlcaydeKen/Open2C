import { describe, expect, it } from 'vitest';
import { createEmptySnapshot } from './input';
import {
  appendHealthSample,
  buildHealthReport,
  circularityScore,
  createHealthSamples,
  deadzoneAsymmetryScore,
  driftScore,
  evaluateHealth,
  HEALTH_MAX_SAMPLES_PER_PHASE,
  HEALTH_PHASES,
  HEALTH_TOTAL_MS,
  healthGradeForScore,
  healthPhaseAt,
  triggerNoiseScore,
  type HealthRunSamples,
  type StickPairSample,
  type TriggerPairSample,
} from './healthScorecard';

const ZERO = { x: 0, y: 0 };

function stick(x: number, y: number) {
  return { x, y };
}

function pair(left = ZERO, right = ZERO): StickPairSample {
  return { left, right };
}

function restSamples(count: number, left = ZERO, right = ZERO): StickPairSample[] {
  return Array.from({ length: count }, () => pair(left, right));
}

function deadzoneSweep(radius: number, otherRadius = radius): StickPairSample[] {
  const left: Array<{ x: number; y: number }> = [
    stick(0, 0),
    stick(radius, 0),
    stick(0, 0),
    stick(-radius, 0),
    stick(0, 0),
    stick(0, radius),
    stick(0, 0),
    stick(0, -radius),
    stick(0, 0),
  ];
  const right: Array<{ x: number; y: number }> = [
    stick(0, 0),
    stick(otherRadius, 0),
    stick(0, 0),
    stick(-otherRadius, 0),
    stick(0, 0),
    stick(0, otherRadius),
    stick(0, 0),
    stick(0, -otherRadius),
    stick(0, 0),
  ];
  return left.map((leftPosition, index) => pair(leftPosition, right[index]));
}

function outerRing(samplesPerSide = 36, radius = 0.9, vary = false): StickPairSample[] {
  const result: StickPairSample[] = [];
  for (let index = 0; index < samplesPerSide; index += 1) {
    const angle = (index / samplesPerSide) * Math.PI * 2;
    const r = vary && index % 2 === 0 ? radius * 0.8 : radius;
    result.push(
      pair(stick(Math.cos(angle) * r, Math.sin(angle) * r), stick(0, 0)),
    );
  }
  return result;
}

function triggerRest(count: number, left = 0, right = 0): TriggerPairSample[] {
  return Array.from({ length: count }, () => ({ left, right }));
}

function excellentSamples(): HealthRunSamples {
  return {
    rest: restSamples(12, stick(0.005, 0.002), stick(0.004, 0.001)),
    deadzone: deadzoneSweep(0.1),
    outer: outerRing(36, 0.9),
    triggers: triggerRest(12, 0.001, 0.002),
  };
}

function collectNumbers(value: unknown, output: number[] = []): number[] {
  if (typeof value === 'number') {
    output.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, output);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      collectNumbers(item, output);
    }
  }
  return output;
}

describe('health phase model', () => {
  it('splits the 15 seconds into four phases with inclusive starts', () => {
    expect(HEALTH_TOTAL_MS).toBe(15000);
    expect(HEALTH_PHASES.map((phase) => [phase.startMs, phase.endMs])).toEqual([
      [0, 2500],
      [2500, 8500],
      [8500, 12500],
      [12500, 15000],
    ]);
    expect(healthPhaseAt(0)?.id).toBe('rest');
    expect(healthPhaseAt(2499.9)?.id).toBe('rest');
    expect(healthPhaseAt(2500)?.id).toBe('deadzone');
    expect(healthPhaseAt(8499)?.id).toBe('deadzone');
    expect(healthPhaseAt(8500)?.id).toBe('outer-ring');
    expect(healthPhaseAt(12499)?.id).toBe('outer-ring');
    expect(healthPhaseAt(12500)?.id).toBe('triggers');
    expect(healthPhaseAt(14999)?.id).toBe('triggers');
    expect(healthPhaseAt(15000)).toBeNull();
    expect(healthPhaseAt(-1)).toBeNull();
    expect(healthPhaseAt(Number.NaN)).toBeNull();
  });

  it('buckets samples by phase, sanitizes non-finite values, and caps memory', () => {
    let samples = createHealthSamples();
    const snapshot = createEmptySnapshot();
    snapshot.leftStick = { x: Number.NaN, y: 0.5 };
    snapshot.rightTrigger = Number.POSITIVE_INFINITY;
    samples = appendHealthSample(samples, 'rest', snapshot);
    samples = appendHealthSample(samples, 'deadzone', snapshot);
    samples = appendHealthSample(samples, 'outer-ring', snapshot);
    samples = appendHealthSample(samples, 'triggers', snapshot);

    expect(samples.rest[0].left).toEqual({ x: 0, y: 0.5 });
    expect(samples.deadzone).toHaveLength(1);
    expect(samples.outer).toHaveLength(1);
    expect(samples.triggers[0]).toEqual({ left: 0, right: 0 });

    let capped = createHealthSamples();
    for (let index = 0; index < HEALTH_MAX_SAMPLES_PER_PHASE + 5; index += 1) {
      capped = appendHealthSample(capped, 'rest', createEmptySnapshot());
    }
    expect(capped.rest).toHaveLength(HEALTH_MAX_SAMPLES_PER_PHASE);
  });
});

describe('health scoring thresholds', () => {
  it('scores drift, deadzone, circularity, trigger noise, and overall grades at boundaries', () => {
    expect(driftScore(0.02)).toBe(100);
    expect(driftScore(0.0201)).toBe(80);
    expect(driftScore(0.05)).toBe(80);
    expect(driftScore(0.0501)).toBe(50);
    expect(driftScore(0.1)).toBe(50);
    expect(driftScore(0.1001)).toBe(0);

    expect(deadzoneAsymmetryScore(15)).toBe(100);
    expect(deadzoneAsymmetryScore(15.1)).toBe(80);
    expect(deadzoneAsymmetryScore(30)).toBe(80);
    expect(deadzoneAsymmetryScore(30.1)).toBe(50);
    expect(deadzoneAsymmetryScore(50)).toBe(50);
    expect(deadzoneAsymmetryScore(50.1)).toBe(0);

    expect(circularityScore(5)).toBe(100);
    expect(circularityScore(5.1)).toBe(80);
    expect(circularityScore(10)).toBe(80);
    expect(circularityScore(10.1)).toBe(50);
    expect(circularityScore(20)).toBe(50);
    expect(circularityScore(20.1)).toBe(0);

    expect(triggerNoiseScore(0.01)).toBe(100);
    expect(triggerNoiseScore(0.0101)).toBe(80);
    expect(triggerNoiseScore(0.03)).toBe(80);
    expect(triggerNoiseScore(0.0301)).toBe(50);
    expect(triggerNoiseScore(0.06)).toBe(50);
    expect(triggerNoiseScore(0.0601)).toBe(0);

    expect(healthGradeForScore(95)).toBe('A');
    expect(healthGradeForScore(90)).toBe('A');
    expect(healthGradeForScore(89.9)).toBe('B');
    expect(healthGradeForScore(75)).toBe('B');
    expect(healthGradeForScore(74.9)).toBe('C');
    expect(healthGradeForScore(60)).toBe('C');
    expect(healthGradeForScore(59.9)).toBe('D');
  });
});

describe('evaluateHealth', () => {
  it('grades a clean synthetic run as A with all checks measured', () => {
    const evaluation = evaluateHealth(excellentSamples());

    expect(evaluation.metrics.map((metric) => metric.status)).toEqual([
      'measured',
      'measured',
      'measured',
      'measured',
    ]);
    expect(evaluation.metrics.every((metric) => metric.score === 100)).toBe(true);
    expect(evaluation.overall).toEqual({
      score: 100,
      grade: 'A',
      gradeLabel: 'Excellent',
      incomplete: false,
      partial: false,
    });

    const drift = evaluation.metrics.find((metric) => metric.id === 'drift');
    expect(drift?.value).toBeCloseTo(0.005385, 4);
    expect(drift?.sampleCount).toBe(12);
    const deadzone = evaluation.metrics.find((metric) => metric.id === 'deadzone');
    expect(deadzone?.value).toBeCloseTo(0, 5);
    const circularity = evaluation.metrics.find((metric) => metric.id === 'circularity');
    expect(circularity?.value).toBeCloseTo(0, 5);
    const trigger = evaluation.metrics.find((metric) => metric.id === 'trigger-noise');
    expect(trigger?.value).toBeCloseTo(0, 5);
  });

  it('marks missing drift and circularity data as not measured and normalizes partial weights', () => {
    const evaluation = evaluateHealth({
      rest: restSamples(12, stick(0.04, 0), stick(0, 0)),
      deadzone: [],
      outer: outerRing(36, 0.9),
      triggers: [],
    });

    expect(evaluation.metrics.find((metric) => metric.id === 'drift')).toMatchObject({
      status: 'measured',
      score: 80,
    });
    expect(evaluation.metrics.find((metric) => metric.id === 'deadzone')).toMatchObject({
      status: 'not-measured',
      value: null,
      score: null,
    });
    expect(evaluation.metrics.find((metric) => metric.id === 'circularity')).toMatchObject({
      status: 'measured',
      score: 100,
    });
    expect(evaluation.metrics.find((metric) => metric.id === 'trigger-noise')).toMatchObject({
      status: 'not-measured',
      value: null,
      score: null,
    });
    // Weights 0.3 + 0.3 normalize: (80 * 0.3 + 100 * 0.3) / 0.6 = 90.
    expect(evaluation.overall).toEqual({
      score: 90,
      grade: 'A',
      gradeLabel: 'Excellent',
      incomplete: false,
      partial: true,
    });
  });

  it('shows incomplete with no grade when fewer than two checks are measured', () => {
    const evaluation = evaluateHealth({
      rest: restSamples(12),
      deadzone: [],
      outer: [],
      triggers: [],
    });

    expect(evaluation.metrics.filter((metric) => metric.status === 'measured')).toHaveLength(1);
    expect(evaluation.overall).toEqual({
      score: null,
      grade: null,
      gradeLabel: 'Incomplete — no grade',
      incomplete: true,
      partial: true,
    });
  });

  it('requires at least 10 rest samples and 10 trigger samples', () => {
    const evaluation = evaluateHealth({
      rest: restSamples(9),
      deadzone: [],
      outer: [],
      triggers: triggerRest(9),
    });
    expect(evaluation.metrics.find((metric) => metric.id === 'drift')?.status).toBe(
      'not-measured',
    );
    expect(evaluation.metrics.find((metric) => metric.id === 'trigger-noise')?.status).toBe(
      'not-measured',
    );
  });

  it('marks deadzone asymmetry as not measured when any direction is missing', () => {
    const partialSweep = deadzoneSweep(0.1).filter((sample) => sample.left.y <= 0.01);
    const evaluation = evaluateHealth({
      rest: restSamples(12),
      deadzone: partialSweep,
      outer: [],
      triggers: [],
    });
    const deadzone = evaluation.metrics.find((metric) => metric.id === 'deadzone');
    expect(deadzone).toMatchObject({
      status: 'not-measured',
      value: null,
      score: null,
    });
  });

  it('computes deadzone asymmetry from direction radii', () => {
    // +X/+Y/-Y at 0.10 and -X at 0.06: max 0.10, min 0.06, mean 0.09 => 44.44%.
    const samples: StickPairSample[] = [
      pair(stick(0, 0), stick(0, 0)),
      pair(stick(0.1, 0), stick(0.1, 0)),
      pair(stick(0, 0), stick(0, 0)),
      pair(stick(-0.06, 0), stick(-0.06, 0)),
      pair(stick(0, 0), stick(0, 0)),
      pair(stick(0, 0.1), stick(0, 0.1)),
      pair(stick(0, 0), stick(0, 0)),
      pair(stick(0, -0.1), stick(0, -0.1)),
    ];
    const evaluation = evaluateHealth({
      rest: restSamples(12),
      deadzone: samples,
      outer: [],
      triggers: [],
    });
    const deadzone = evaluation.metrics.find((metric) => metric.id === 'deadzone');
    expect(deadzone?.status).toBe('measured');
    expect(deadzone?.value).toBeCloseTo((0.04 / 0.09) * 100, 4);
    expect(deadzone?.score).toBe(50);
  });

  it('requires 30 edge samples and 6 sectors for circularity', () => {
    const straightLine = outerRing(36, 0.9).map(() => pair(stick(0.9, 0), stick(0, 0)));
    const tooFewSectors = evaluateHealth({
      rest: restSamples(12),
      deadzone: [],
      outer: straightLine,
      triggers: [],
    });
    expect(tooFewSectors.metrics.find((metric) => metric.id === 'circularity')?.status).toBe(
      'not-measured',
    );

    const tooFewSamples = evaluateHealth({
      rest: restSamples(12),
      deadzone: [],
      outer: outerRing(10, 0.9),
      triggers: [],
    });
    expect(tooFewSamples.metrics.find((metric) => metric.id === 'circularity')?.status).toBe(
      'not-measured',
    );

    const varied = evaluateHealth({
      rest: restSamples(12),
      deadzone: [],
      outer: outerRing(36, 0.9, true),
      triggers: [],
    });
    const circularity = varied.metrics.find((metric) => metric.id === 'circularity');
    expect(circularity?.status).toBe('measured');
    // Half at 0.72, half at 0.90; R = 0.81; mean error = 11.111%.
    expect(circularity?.value).toBeCloseTo(11.1111, 3);
    expect(circularity?.score).toBe(50);
  });

  it('marks trigger noise invalid when a trigger mean is above 0.10', () => {
    const evaluation = evaluateHealth({
      rest: restSamples(12),
      deadzone: [],
      outer: [],
      triggers: triggerRest(12, 0.2, 0),
    });
    const trigger = evaluation.metrics.find((metric) => metric.id === 'trigger-noise');
    expect(trigger).toMatchObject({
      status: 'invalid',
      score: null,
      note: 'Keep triggers released and re-run.',
      sampleCount: 12,
    });
    expect(trigger?.value).toBeCloseTo(0, 5);
  });

  it('computes trigger range and score', () => {
    const values = Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? 0.0 : 0.02));
    const evaluation = evaluateHealth({
      rest: restSamples(12),
      deadzone: [],
      outer: [],
      triggers: values.map((value) => ({ left: value, right: 0 })),
    });
    const trigger = evaluation.metrics.find((metric) => metric.id === 'trigger-noise');
    expect(trigger?.status).toBe('measured');
    expect(trigger?.value).toBeCloseTo(0.02, 6);
    expect(trigger?.score).toBe(80);
  });

  it('never returns NaN or Infinity in metrics or reports', () => {
    const samples: HealthRunSamples = {
      rest: restSamples(12, stick(Number.NaN, Number.POSITIVE_INFINITY), stick(0, 0)),
      deadzone: deadzoneSweep(0.1),
      outer: outerRing(36, 0.9).map(() =>
        pair(stick(Number.NaN, Number.NEGATIVE_INFINITY), stick(0, 0)),
      ),
      triggers: triggerRest(12, Number.NaN, Number.POSITIVE_INFINITY),
    };
    const evaluation = evaluateHealth(samples);
    const numbers = collectNumbers(evaluation);
    expect(numbers.every((value) => Number.isFinite(value))).toBe(true);

    const report = buildHealthReport(samples, {
      controllerName: 'Test pad',
      controllerId: 'pad-1',
      driverId: 'universal-gamepad',
      capabilityTier: 'universal-gamepad',
      generatedAt: '2026-12-31T12:00:00.000Z',
    });
    expect(collectNumbers(report).every((value) => Number.isFinite(value))).toBe(true);
  });
});

describe('buildHealthReport', () => {
  it('builds a report with controller metadata, metrics, and notes', () => {
    const samples = excellentSamples();
    const report = buildHealthReport(samples, {
      controllerName: '  Generic USB Gamepad  ',
      controllerId: 'Generic USB Gamepad (STANDARD GAMEPAD)',
      driverId: 'universal-gamepad',
      capabilityTier: 'universal-gamepad',
      generatedAt: '2026-12-31T12:00:00.000Z',
    });

    expect(report).toMatchObject({
      format: 'open2c-health',
      version: 1,
      generatedAt: '2026-12-31T12:00:00.000Z',
      controller: {
        name: 'Generic USB Gamepad',
        id: 'Generic USB Gamepad (STANDARD GAMEPAD)',
      },
      driverId: 'universal-gamepad',
      capabilityTier: 'universal-gamepad',
      overall: {
        score: 100,
        grade: 'A',
        gradeLabel: 'Excellent',
        incomplete: false,
        partial: false,
      },
    });
    expect(report.metrics).toHaveLength(4);
    expect(report.notes).toContain('App-only estimate. This does not change your controller.');
    expect(report.notes.some((note) => note.includes('Partial run'))).toBe(false);
  });

  it('adds partial notes for missing checks', () => {
    const report = buildHealthReport(
      {
        rest: restSamples(12),
        deadzone: [],
        outer: [],
        triggers: [],
      },
      { generatedAt: '2026-12-31T12:00:00.000Z' },
    );

    expect(report.overall.incomplete).toBe(true);
    expect(report.overall.gradeLabel).toBe('Incomplete — no grade');
    expect(report.notes[0]).toContain('Partial run');
    expect(report.notes).toContain('App-only estimate. This does not change your controller.');
    expect(report.controller.name).toBe('Unknown controller');
  });
});
