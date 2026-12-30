import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '../domain/schemas';
import {
  createDefaultProfiles,
  deleteProfile,
  insertProfiles,
  isIndexedDbAvailable,
  loadProfiles,
  PROFILE_DB_NAME,
  replaceProfiles,
  saveProfile,
} from './storage';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  const timestamp = '2026-12-29T10:00:00.000Z';
  return {
    id: '3f2f7a3e-5c4d-4c2b-9a1b-123456789abc',
    name: 'Test curve',
    curve: { kind: 'linear' },
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

async function deleteTestDatabase(): Promise<void> {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(PROFILE_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

async function putRawProfile(value: unknown): Promise<void> {
  const db = await openDB(PROFILE_DB_NAME, 1);
  try {
    await db.put('profiles', value);
  } finally {
    db.close();
  }
}

beforeEach(async () => {
  await deleteTestDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('profile storage', () => {
  it('seeds the 3 default profiles on first open and keeps them on later loads', async () => {
    const first = await loadProfiles();
    expect(first.skipped).toBe(0);
    expect(first.profiles.map((profile) => profile.name).sort()).toEqual([
      'Hair-trigger',
      'Linear',
      'Progressive',
    ]);
    expect(first.profiles.map((profile) => profile.curve.kind).sort()).toEqual([
      'aggressive',
      'linear',
      'progressive',
    ]);

    const second = await loadProfiles();
    expect(second.profiles.map((profile) => profile.id)).toEqual(
      first.profiles.map((profile) => profile.id),
    );
  });

  it('creates default profiles with valid fields and unique ids', () => {
    const defaults = createDefaultProfiles(new Date('2026-12-29T12:00:00.000Z'));
    expect(defaults).toHaveLength(3);
    expect(new Set(defaults.map((profile) => profile.id)).size).toBe(3);
    expect(defaults.every((profile) => profile.createdAt === '2026-12-29T12:00:00.000Z')).toBe(true);
  });

  it('saves a valid profile and reads it back', async () => {
    const profile = makeProfile();
    await expect(saveProfile(profile)).resolves.toEqual(profile);

    const loaded = await loadProfiles();
    expect(loaded.profiles).toContainEqual(profile);
    expect(loaded.profiles).toHaveLength(4);
  });

  it('rejects invalid profiles before writing', async () => {
    const before = await loadProfiles();
    await expect(saveProfile({ ...makeProfile(), name: '   ' })).rejects.toThrow();

    const after = await loadProfiles();
    expect(after.profiles).toHaveLength(before.profiles.length);
  });

  it('deletes a profile by id', async () => {
    const seeded = await loadProfiles();
    const target = seeded.profiles[0];

    await deleteProfile(target.id);

    const after = await loadProfiles();
    expect(after.profiles).toHaveLength(seeded.profiles.length - 1);
    expect(after.profiles.some((profile) => profile.id === target.id)).toBe(false);
  });

  it('replaces all profiles only when every input is valid', async () => {
    const next = makeProfile({
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Replacement',
      curve: { kind: 'custom', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
    });

    await replaceProfiles([next]);
    const afterReplace = await loadProfiles();
    expect(afterReplace.profiles).toEqual([next]);

    await expect(replaceProfiles([next, { ...makeProfile(), name: '' }])).rejects.toThrow();
    const afterBadReplace = await loadProfiles();
    expect(afterBadReplace.profiles).toEqual([next]);
  });

  it('inserts profiles in one transaction and gives colliding ids new UUIDs', async () => {
    const seeded = await loadProfiles();
    const existing = seeded.profiles[0];
    const fresh = makeProfile({
      id: '55555555-5555-4555-8555-555555555555',
      name: 'Fresh import',
    });
    const colliding = makeProfile({
      id: existing.id,
      name: 'Imported copy',
      remap: [{ from: 'a', to: 'b' }],
    });
    const duplicateInBatch = makeProfile({
      id: fresh.id,
      name: 'Second copy',
    });

    const saved = await insertProfiles([fresh, colliding, duplicateInBatch]);

    expect(saved).toHaveLength(3);
    expect(saved[0].id).toBe(fresh.id);
    expect(saved[1].id).not.toBe(existing.id);
    expect(saved[1].name).toBe('Imported copy');
    expect(saved[1].remap).toEqual([{ from: 'a', to: 'b' }]);
    expect(saved[2].id).not.toBe(fresh.id);
    expect(new Set(saved.map((profile) => profile.id)).size).toBe(3);

    const after = await loadProfiles();
    expect(after.profiles).toHaveLength(6);
    const original = after.profiles.find((profile) => profile.id === existing.id);
    expect(original?.name).toBe(existing.name);
  });

  it('rejects the whole insert when any profile is invalid', async () => {
    const before = await loadProfiles();
    await expect(
      insertProfiles([
        makeProfile({ id: '66666666-6666-4666-8666-666666666666', name: 'Valid import' }),
        { ...makeProfile(), name: '' },
      ]),
    ).rejects.toThrow();
    const after = await loadProfiles();
    expect(after.profiles).toHaveLength(before.profiles.length);
  });

  it('skips invalid stored records and counts them', async () => {
    await loadProfiles();
    await putRawProfile({ id: 'broken', name: '', curve: { kind: 'nope' } });

    const loaded = await loadProfiles();

    expect(loaded.skipped).toBe(1);
    expect(loaded.profiles).toHaveLength(3);
  });

  it('throws a clear error when IndexedDB is not available', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(isIndexedDbAvailable()).toBe(false);
    await expect(loadProfiles()).rejects.toThrow('IndexedDB is not available');
  });
});
