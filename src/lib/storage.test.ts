import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MacroProfile } from '../domain/macros';
import type { Profile } from '../domain/schemas';
import type { DeviceManifest } from '../domain/manifests';
import {
  createDefaultProfiles,
  deleteMacro,
  deleteManifest,
  deleteProfile,
  insertProfiles,
  isIndexedDbAvailable,
  loadMacros,
  loadManifests,
  loadProfiles,
  PROFILE_DB_NAME,
  replaceProfiles,
  saveMacro,
  saveManifest,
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

function makeMacro(overrides: Partial<MacroProfile> = {}): MacroProfile {
  const timestamp = '2026-12-31T10:00:00.000Z';
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    name: 'Test macro',
    durationFrames: 120,
    loopMode: 'once',
    loopCount: 1,
    steps: [{ kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 }],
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
  const db = await openDB(PROFILE_DB_NAME, 3);
  try {
    await db.put('profiles', value);
  } finally {
    db.close();
  }
}

async function putRawMacro(value: unknown): Promise<void> {
  const db = await openDB(PROFILE_DB_NAME, 3);
  try {
    await db.put('macros', value);
  } finally {
    db.close();
  }
}

async function putRawManifest(value: unknown): Promise<void> {
  const db = await openDB(PROFILE_DB_NAME, 3);
  try {
    await db.put('manifests', value);
  } finally {
    db.close();
  }
}

function makeManifest(overrides: Partial<DeviceManifest> = {}): DeviceManifest {
  return {
    format: 'open2c-device-manifest',
    version: 1,
    id: 'custom-test-pad',
    name: 'Custom Test Pad',
    evidence: 'generated-draft',
    origin: 'custom',
    match: { vendorId: 0x1234, productIds: [0x5678], usagePages: [0x01] },
    capabilities: {
      readVerified: false,
      writeVerified: false,
      readOnlyProbes: false,
      telemetry: false,
    },
    ...overrides,
  };
}

async function createVersionTwoDatabase(profile: Profile, macro: MacroProfile): Promise<void> {
  const db = await openDB(PROFILE_DB_NAME, 2, {
    upgrade(database) {
      database.createObjectStore('profiles', { keyPath: 'id' });
      database.createObjectStore('macros', { keyPath: 'id' });
    },
  });
  try {
    await db.put('profiles', profile);
    await db.put('macros', macro);
  } finally {
    db.close();
  }
}

async function createVersionOneDatabase(profile: Profile): Promise<void> {
  const db = await openDB(PROFILE_DB_NAME, 1, {
    upgrade(database) {
      database.createObjectStore('profiles', { keyPath: 'id' });
    },
  });
  try {
    await db.put('profiles', profile);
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

describe('macro storage and v2 migration', () => {
  it('keeps v1 profiles data when upgrading to version 2 and adds the macros store', async () => {
    const legacyProfile = makeProfile({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Legacy curve',
    });
    await createVersionOneDatabase(legacyProfile);

    const loadedProfiles = await loadProfiles();
    expect(loadedProfiles.skipped).toBe(0);
    expect(loadedProfiles.profiles).toEqual([legacyProfile]);

    const emptyMacros = await loadMacros();
    expect(emptyMacros).toEqual({ macros: [], skipped: 0 });

    const macro = makeMacro();
    await saveMacro(macro);
    const loadedMacros = await loadMacros();
    expect(loadedMacros.macros).toEqual([macro]);

    const profilesAfter = await loadProfiles();
    expect(profilesAfter.profiles).toEqual([legacyProfile]);
  });

  it('saves, reads, and deletes macros', async () => {
    const macro = makeMacro();
    await expect(saveMacro(macro)).resolves.toEqual(macro);
    expect((await loadMacros()).macros).toEqual([macro]);

    const updated = { ...macro, name: 'Updated macro', updatedAt: '2026-12-31T11:00:00.000Z' };
    await saveMacro(updated);
    expect((await loadMacros()).macros).toEqual([updated]);

    await deleteMacro(macro.id);
    expect((await loadMacros()).macros).toEqual([]);
  });

  it('rejects invalid macros before writing', async () => {
    const before = await loadMacros();
    await expect(saveMacro({ ...makeMacro(), name: '' })).rejects.toThrow();
    await expect(
      saveMacro({
        ...makeMacro(),
        steps: [{ kind: 'button', button: 'a', startFrame: 100, durationFrames: 30 }],
      }),
    ).rejects.toThrow();
    expect(await loadMacros()).toEqual(before);
  });

  it('skips invalid stored macro rows and counts them', async () => {
    await loadMacros();
    await putRawMacro({ id: 'broken', name: '', durationFrames: 0, steps: [] });

    const loaded = await loadMacros();
    expect(loaded.skipped).toBe(1);
    expect(loaded.macros).toEqual([]);
  });

  it('throws a clear error when IndexedDB is not available', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(loadMacros()).rejects.toThrow('IndexedDB is not available');
    await expect(saveMacro(makeMacro())).rejects.toThrow('IndexedDB is not available');
  });
});

describe('manifest storage and v2 -> v3 migration', () => {
  it('keeps v2 profiles and macros when upgrading to version 3 and adds the manifests store', async () => {
    const legacyProfile = makeProfile({
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Legacy v2 curve',
    });
    const legacyMacro = makeMacro({ id: '33333333-3333-4333-8333-333333333333' });
    await createVersionTwoDatabase(legacyProfile, legacyMacro);

    const profiles = await loadProfiles();
    expect(profiles.skipped).toBe(0);
    expect(profiles.profiles).toEqual([legacyProfile]);

    const macros = await loadMacros();
    expect(macros).toEqual({ macros: [legacyMacro], skipped: 0 });

    const manifests = await loadManifests();
    expect(manifests).toEqual({ manifests: [], skipped: 0 });

    const custom = makeManifest();
    await expect(saveManifest(custom)).resolves.toEqual(custom);
    expect((await loadManifests()).manifests).toEqual([custom]);
    expect((await loadProfiles()).profiles).toEqual([legacyProfile]);
    expect((await loadMacros()).macros).toEqual([legacyMacro]);
  });

  it('saves, reads, and deletes custom manifests', async () => {
    const custom = makeManifest();
    await expect(saveManifest(custom)).resolves.toEqual(custom);
    expect((await loadManifests()).manifests).toEqual([custom]);

    const second = makeManifest({ id: 'custom-second', name: 'Second Pad' });
    await saveManifest(second);
    expect((await loadManifests()).manifests.map((item) => item.id).sort()).toEqual([
      'custom-second',
      'custom-test-pad',
    ]);

    await deleteManifest(custom.id);
    expect((await loadManifests()).manifests).toEqual([second]);
  });

  it('rejects built-in origin and writeVerified custom manifests before writing', async () => {
    await expect(saveManifest(makeManifest({ origin: 'builtin' }))).rejects.toThrow(
      'Only custom manifests',
    );
    await expect(
      saveManifest(
        makeManifest({
          capabilities: {
            readVerified: true,
            writeVerified: true,
            readOnlyProbes: false,
            telemetry: false,
          },
        }),
      ),
    ).rejects.toThrow();
    await expect(saveManifest({ ...makeManifest(), name: '' })).rejects.toThrow();
    expect(await loadManifests()).toEqual({ manifests: [], skipped: 0 });
  });

  it('skips invalid stored manifest rows and counts them', async () => {
    await loadManifests();
    await putRawManifest({ id: 'broken', name: '', origin: 'custom' });
    await putRawManifest({ ...makeManifest({ origin: 'builtin' }) });

    const loaded = await loadManifests();
    expect(loaded.skipped).toBe(2);
    expect(loaded.manifests).toEqual([]);
  });

  it('throws a clear error when IndexedDB is not available for manifests', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(loadManifests()).rejects.toThrow('IndexedDB is not available');
    await expect(saveManifest(makeManifest())).rejects.toThrow('IndexedDB is not available');
  });
});
