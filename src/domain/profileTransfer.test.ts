import { describe, expect, it } from 'vitest';
import {
  buildProfileExportFile,
  buildProfileExportJson,
  MAX_IMPORT_BYTES,
  parseProfileImport,
} from './profileTransfer';
import { MAX_IMPORT_PROFILES, type Profile } from './schemas';

const profile: Profile = {
  id: '3f2f7a3e-5c4d-4c2b-9a1b-123456789abc',
  name: 'My Curve',
  curve: { kind: 'linear' },
  remap: [{ from: 'a', to: 'b' }],
  createdAt: '2026-12-29T10:00:00.000Z',
  updatedAt: '2026-12-29T10:00:00.000Z',
};

const baseFile = {
  format: 'open2c-profiles',
  version: 1,
  exportedAt: '2026-12-30T10:00:00.000Z',
  profiles: [profile],
};

function json(value: unknown): string {
  return JSON.stringify(value);
}

describe('profile export builder', () => {
  it('builds a strict export file with format, version, timestamp, and profiles', () => {
    const file = buildProfileExportFile([profile], new Date('2026-12-30T12:00:00.000Z'));

    expect(file).toEqual({
      format: 'open2c-profiles',
      version: 1,
      exportedAt: '2026-12-30T12:00:00.000Z',
      profiles: [profile],
    });
    expect(JSON.parse(buildProfileExportJson([profile])).profiles).toHaveLength(1);
  });

  it('omits remap when it is not present and copies profile data', () => {
    const plain: Profile = { ...profile, remap: undefined };
    const file = buildProfileExportFile([plain]);
    expect(file.profiles[0]).not.toHaveProperty('remap');
    expect(file.profiles[0].curve).not.toBe(plain.curve);
  });
});

describe('profile import parser', () => {
  it('parses a valid export file', () => {
    const result = parseProfileImport(json(baseFile));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.profiles).toEqual([profile]);
    }
  });

  it('rejects invalid JSON and non-object files', () => {
    expect(parseProfileImport('{nope')).toEqual({
      ok: false,
      error: 'Invalid JSON file. Check that the file is valid JSON.',
    });
    expect(parseProfileImport('[]').ok).toBe(false);
    expect(parseProfileImport('"text"').ok).toBe(false);
  });

  it('rejects files larger than 256 KB before parsing', () => {
    const big = 'x'.repeat(MAX_IMPORT_BYTES + 1);
    const result = parseProfileImport(big);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('too large');
    }
  });

  it('rejects wrong format, wrong version, and a missing profiles list', () => {
    const wrongFormat = parseProfileImport(json({ ...baseFile, format: 'other' }));
    expect(wrongFormat.ok).toBe(false);
    if (!wrongFormat.ok) {
      expect(wrongFormat.error).toContain('Unsupported file format');
    }

    const wrongVersion = parseProfileImport(json({ ...baseFile, version: 9 }));
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.error).toContain('Unsupported file version');
    }

    const noProfiles = parseProfileImport(json({ ...baseFile, profiles: 'none' }));
    expect(noProfiles.ok).toBe(false);
    if (!noProfiles.ok) {
      expect(noProfiles.error).toContain('must be a list');
    }
  });

  it('rejects more than 100 profiles and accepts exactly 100', () => {
    const many = Array.from({ length: MAX_IMPORT_PROFILES + 1 }, (_, index) => ({
      ...profile,
      id: `${String(index).padStart(8, '0')}-1111-4111-8111-111111111111`,
    }));
    const tooMany = parseProfileImport(json({ ...baseFile, profiles: many }));
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.error).toContain('Too many profiles');
    }

    const ok = parseProfileImport(json({ ...baseFile, profiles: many.slice(0, MAX_IMPORT_PROFILES) }));
    expect(ok.ok).toBe(true);
  });

  it('rejects unknown keys, invalid profile fields, and invalid remap entries with clear reasons', () => {
    const extraKey = parseProfileImport(json({ ...baseFile, extra: true }));
    expect(extraKey.ok).toBe(false);

    const extraProfileKey = parseProfileImport(
      json({ ...baseFile, profiles: [{ ...profile, extra: true }] }),
    );
    expect(extraProfileKey.ok).toBe(false);
    if (!extraProfileKey.ok) {
      expect(extraProfileKey.error).toContain('Profile 1 is not valid');
    }

    const badName = parseProfileImport(
      json({ ...baseFile, profiles: [{ ...profile, name: '   ' }] }),
    );
    expect(badName.ok).toBe(false);
    if (!badName.ok) {
      expect(badName.error).toContain('Profile 1');
      expect(badName.error).toContain('name');
    }

    const badRemap = parseProfileImport(
      json({
        ...baseFile,
        profiles: [
          {
            ...profile,
            remap: [
              { from: 'a', to: 'b' },
              { from: 'x', to: 'b' },
            ],
          },
        ],
      }),
    );
    expect(badRemap.ok).toBe(false);
    if (!badRemap.ok) {
      expect(badRemap.error).toContain('Profile 1');
      expect(badRemap.error).toContain('remap');
    }

    const badDate = parseProfileImport(
      json({ ...baseFile, exportedAt: 'yesterday' }),
    );
    expect(badDate.ok).toBe(false);
    if (!badDate.ok) {
      expect(badDate.error).toContain('exportedAt');
    }
  });
});
