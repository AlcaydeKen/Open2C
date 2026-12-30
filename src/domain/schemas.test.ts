import { describe, expect, it } from 'vitest';
import {
  MAX_IMPORT_PROFILES,
  ProfileExportFileSchema,
  ProfileSchema,
  RemapSchema,
  TriggerCurveSchema,
} from './schemas';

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
    expect(ProfileSchema.safeParse({ ...baseProfile, extra: true }).success).toBe(false);
  });
});

describe('RemapSchema and ProfileSchema remap', () => {
  it('accepts a one-to-one remap and an empty remap', () => {
    const remap = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ];
    expect(RemapSchema.safeParse(remap).success).toBe(true);
    expect(RemapSchema.safeParse([]).success).toBe(true);
    expect(ProfileSchema.safeParse({ ...baseProfile, remap }).success).toBe(true);
  });

  it('rejects unknown buttons, duplicate sources, duplicate targets, and identity entries', () => {
    expect(RemapSchema.safeParse([{ from: 'a', to: 'jump' }]).success).toBe(false);
    expect(
      RemapSchema.safeParse([
        { from: 'a', to: 'b' },
        { from: 'a', to: 'x' },
      ]).success,
    ).toBe(false);
    expect(
      RemapSchema.safeParse([
        { from: 'a', to: 'b' },
        { from: 'x', to: 'b' },
      ]).success,
    ).toBe(false);
    expect(RemapSchema.safeParse([{ from: 'a', to: 'a' }]).success).toBe(false);
  });

  it('rejects remap entries with unknown keys and more than 15 entries', () => {
    expect(RemapSchema.safeParse([{ from: 'a', to: 'b', extra: 1 }]).success).toBe(false);
    expect(RemapSchema.safeParse({ from: 'a', to: 'b' }).success).toBe(false);
    expect(
      RemapSchema.safeParse(
        Array.from({ length: 16 }, (_, index) => ({
          from: ['a', 'b', 'x', 'y', 'lb', 'rb', 'view', 'start', 'l3', 'r3', 'guide', 'up', 'down', 'left', 'right'][index % 15],
          to: ['a', 'b', 'x', 'y', 'lb', 'rb', 'view', 'start', 'l3', 'r3', 'guide', 'up', 'down', 'left', 'right'][(index + 1) % 15],
        })),
      ).success,
    ).toBe(false);
  });
});

describe('ProfileExportFileSchema', () => {
  const exportFile = {
    format: 'open2c-profiles',
    version: 1,
    exportedAt: '2026-12-30T10:00:00.000Z',
    profiles: [baseProfile],
  };

  it('accepts a valid export file', () => {
    const parsed = ProfileExportFileSchema.parse(exportFile);
    expect(parsed.profiles).toHaveLength(1);
  });

  it('rejects wrong format, wrong version, bad timestamps, unknown keys, and too many profiles', () => {
    expect(ProfileExportFileSchema.safeParse({ ...exportFile, format: 'other' }).success).toBe(false);
    expect(ProfileExportFileSchema.safeParse({ ...exportFile, version: 2 }).success).toBe(false);
    expect(ProfileExportFileSchema.safeParse({ ...exportFile, exportedAt: 'now' }).success).toBe(false);
    expect(ProfileExportFileSchema.safeParse({ ...exportFile, extra: true }).success).toBe(false);
    expect(
      ProfileExportFileSchema.safeParse({
        ...exportFile,
        profiles: Array.from({ length: MAX_IMPORT_PROFILES + 1 }, () => baseProfile),
      }).success,
    ).toBe(false);
    expect(
      ProfileExportFileSchema.safeParse({
        ...exportFile,
        profiles: Array.from({ length: MAX_IMPORT_PROFILES }, () => baseProfile),
      }).success,
    ).toBe(true);
  });
});
