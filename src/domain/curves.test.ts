import { describe, expect, it } from 'vitest';
import {
  addCustomPoint,
  cloneCurve,
  curveForKind,
  DEFAULT_CUSTOM_POINTS,
  evaluateCurve,
  MAX_CUSTOM_POINTS,
  removeCustomPoint,
  sampleCurve,
  validateCustomPoints,
  type TriggerCurve,
} from './curves';

const bent: TriggerCurve = {
  kind: 'custom',
  points: [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.5 },
    { x: 1, y: 1 },
  ],
};

describe('evaluateCurve', () => {
  it('evaluates the linear preset', () => {
    const curve: TriggerCurve = { kind: 'linear' };
    expect(evaluateCurve(curve, 0)).toBe(0);
    expect(evaluateCurve(curve, 0.25)).toBe(0.25);
    expect(evaluateCurve(curve, 1)).toBe(1);
  });

  it('evaluates the hair-trigger preset', () => {
    const curve: TriggerCurve = { kind: 'aggressive' };
    expect(evaluateCurve(curve, 0)).toBe(0);
    expect(evaluateCurve(curve, 0.25)).toBeCloseTo(0.5, 6);
    expect(evaluateCurve(curve, 1)).toBe(1);
  });

  it('evaluates the progressive preset', () => {
    const curve: TriggerCurve = { kind: 'progressive' };
    expect(evaluateCurve(curve, 0)).toBe(0);
    expect(evaluateCurve(curve, 0.5)).toBeCloseTo(0.25, 6);
    expect(evaluateCurve(curve, 1)).toBe(1);
  });

  it('interpolates custom points linearly', () => {
    expect(evaluateCurve(bent, 0)).toBe(0);
    expect(evaluateCurve(bent, 0.125)).toBeCloseTo(0.25, 6);
    expect(evaluateCurve(bent, 0.25)).toBeCloseTo(0.5, 6);
    expect(evaluateCurve(bent, 0.625)).toBeCloseTo(0.75, 6);
    expect(evaluateCurve(bent, 1)).toBe(1);
  });

  it('clamps inputs and outputs to 0-1', () => {
    expect(evaluateCurve(bent, -2)).toBe(0);
    expect(evaluateCurve(bent, 2)).toBe(1);
    expect(evaluateCurve(bent, Number.NaN)).toBe(0);
    expect(
      evaluateCurve(
        {
          kind: 'custom',
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
        0.5,
      ),
    ).toBeCloseTo(0.5, 6);
  });

  it('falls back to linear for a custom curve with too few points', () => {
    expect(
      evaluateCurve({ kind: 'custom', points: [{ x: 0, y: 0 }] }, 0.4),
    ).toBeCloseTo(0.4, 6);
  });
});

describe('sampleCurve', () => {
  it('returns 101 points from 0 to 1 by default', () => {
    const points = sampleCurve({ kind: 'progressive' });
    expect(points).toHaveLength(101);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[100]).toEqual({ x: 1, y: 1 });
    expect(points[50]).toEqual({ x: 0.5, y: 0.25 });
  });
});

describe('validateCustomPoints', () => {
  it('accepts the default points and bent points', () => {
    expect(validateCustomPoints(DEFAULT_CUSTOM_POINTS)).toBeNull();
    expect(validateCustomPoints(bent.points)).toBeNull();
  });

  it('rejects a wrong point count', () => {
    expect(validateCustomPoints([{ x: 0, y: 0 }])?.message).toContain('between 2 and 8');
    const nine = Array.from({ length: MAX_CUSTOM_POINTS + 1 }, (_, index) => ({
      x: index / MAX_CUSTOM_POINTS,
      y: index / MAX_CUSTOM_POINTS,
    }));
    expect(validateCustomPoints(nine)?.message).toContain('between 2 and 8');
  });

  it('rejects out-of-range or non-finite values with an index', () => {
    const issue = validateCustomPoints([
      { x: 0, y: 0 },
      { x: 0.5, y: 1.2 },
      { x: 1, y: 1 },
    ]);
    expect(issue).toMatchObject({ index: 1, field: 'y' });
    expect(validateCustomPoints([{ x: 0, y: 0 }, { x: Number.NaN, y: 0.5 }, { x: 1, y: 1 }])).toMatchObject({
      index: 1,
      field: 'x',
    });
  });

  it('rejects X values that do not increase', () => {
    const issue = validateCustomPoints([
      { x: 0, y: 0 },
      { x: 0.6, y: 0.3 },
      { x: 0.6, y: 0.7 },
      { x: 1, y: 1 },
    ]);
    expect(issue).toMatchObject({ index: 2, field: 'x' });
    expect(issue?.message).toContain('increase');
  });

  it('requires fixed endpoints', () => {
    expect(
      validateCustomPoints([
        { x: 0, y: 0.1 },
        { x: 0.5, y: 0.5 },
        { x: 1, y: 1 },
      ])?.message,
    ).toContain('first point');
    expect(
      validateCustomPoints([
        { x: 0, y: 0 },
        { x: 0.5, y: 0.5 },
        { x: 1, y: 0.9 },
      ])?.message,
    ).toContain('last point');
  });
});

describe('custom point editing', () => {
  it('adds a point in the widest gap', () => {
    const points = addCustomPoint(DEFAULT_CUSTOM_POINTS);
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 0.25, y: 0.25 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ]);
    expect(validateCustomPoints(points)).toBeNull();
  });

  it('does not add more than the maximum points', () => {
    const full = Array.from({ length: MAX_CUSTOM_POINTS }, (_, index) => ({
      x: index / (MAX_CUSTOM_POINTS - 1),
      y: index / (MAX_CUSTOM_POINTS - 1),
    }));
    expect(addCustomPoint(full)).toBe(full);
  });

  it('removes only interior points', () => {
    const points = addCustomPoint(DEFAULT_CUSTOM_POINTS);
    expect(removeCustomPoint(points, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ]);
    expect(removeCustomPoint(points, 0)).toBe(points);
    expect(removeCustomPoint(points, points.length - 1)).toBe(points);
    const pair = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    expect(removeCustomPoint(pair, 1)).toBe(pair);
  });
});

describe('curve helpers', () => {
  it('clones custom points independently', () => {
    const curve = cloneCurve(bent);
    expect(curve).toEqual(bent);
    if (curve.kind === 'custom') {
      curve.points[1].y = 0.9;
    }
    expect(bent.kind === 'custom' ? bent.points[1].y : null).toBe(0.5);
  });

  it('keeps custom points when selecting custom again', () => {
    const next = curveForKind('custom', bent);
    expect(next).toEqual(bent);
    if (next.kind === 'custom') {
      next.points[0].x = 0;
      next.points.pop();
    }
    expect(bent.kind === 'custom' ? bent.points.length : 0).toBe(3);
    expect(curveForKind('progressive', bent)).toEqual({ kind: 'progressive' });
  });

  it('starts custom curves from the default points', () => {
    expect(curveForKind('custom', { kind: 'linear' })).toEqual({
      kind: 'custom',
      points: DEFAULT_CUSTOM_POINTS,
    });
  });
});
