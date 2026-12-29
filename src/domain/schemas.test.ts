import { describe, expect, it } from 'vitest';
import { ProfileSchema, TriggerCurveSchema } from './schemas';

const baseProfile = {
  id: '3f2f7a3e-5c4d-4c2b-9a1b-123456789abc',
  name: 'My Curve',
  curve: { kind: 'linear' },
  createdAt: '2026-12-29T10:00:00.000Z',
  updatedAt: '2026-12-29T10:00:00.000Z',
};

const customCurve = {
  kind: 'custom',
  points: [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.5 },
    { x: 1, y: 1 },
  ],
};

describe('TriggerCurveSchema', () => {
  it('accepts every curve kind', () => {
    for (const curve of [
      { kind: 'linear' },
      { kind: 'aggressive' },
      { kind: 'progressive' },
      customCurve,
    ]) {
      expect(TriggerCurveSchema.safeParse(curve).success).toBe(true);
    }
  });

  it('rejects an unknown curve kind', () => {
    expect(TriggerCurveSchema.safeParse({ kind: 'exponential' }).success).toBe(false);
  });

  it('rejects invalid custom points with the point path', () => {
    const outOfRange = TriggerCurveSchema.safeParse({
      kind: 'custom',
      points: [
        { x: 0, y: 0 },
        { x: 0.5, y: 1.5 },
        { x: 1, y: 1 },
      ],
    });
    expect(outOfRange.success).toBe(false);

    const unsorted = TriggerCurveSchema.safeParse({
      kind: 'custom',
      points: [
        { x: 0, y: 0 },
        { x: 0.6, y: 0.4 },
        { x: 0.6, y: 0.6 },
        { x: 1, y: 1 },
      ],
    });
    expect(unsorted.success).toBe(false);

    const missingStart = TriggerCurveSchema.safeParse({
      kind: 'custom',
      points: [
        { x: 0, y: 0.2 },
        { x: 1, y: 1 },
      ],
    });
    expect(missingStart.success).toBe(false);

    const missingEnd = TriggerCurveSchema.safeParse({
      kind: 'custom',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0.8 },
      ],
    });
    expect(missingEnd.success).toBe(false);
  });

  it('rejects a custom curve with one point', () => {
    expect(
      TriggerCurveSchema.safeParse({ kind: 'custom', points: [{ x: 0, y: 0 }] }).success,
    ).toBe(false);
  });
});

describe('ProfileSchema', () => {
  it('parses a valid profile and trims the name', () => {
    const parsed = ProfileSchema.parse({ ...baseProfile, name: '  My Curve  ' });
    expect(parsed.name).toBe('My Curve');
    expect(parsed.curve).toEqual({ kind: 'linear' });
  });

  it('parses a valid custom profile', () => {
    const parsed = ProfileSchema.parse({ ...baseProfile, curve: customCurve });
    expect(parsed.curve).toEqual(customCurve);
  });

  it('rejects empty, whitespace-only, and too-long names', () => {
    expect(ProfileSchema.safeParse({ ...baseProfile, name: '' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, name: '   ' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, name: 'a'.repeat(61) }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, name: 'a'.repeat(60) }).success).toBe(true);
  });

  it('rejects bad ids, bad timestamps, missing fields, and bad curves', () => {
    expect(ProfileSchema.safeParse({ ...baseProfile, id: 'not-a-uuid' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, name: undefined }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, createdAt: 'yesterday' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, curve: { kind: 'nope' } }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...baseProfile, extra: true }).data).not.toHaveProperty(
      'extra',
    );
  });
});
