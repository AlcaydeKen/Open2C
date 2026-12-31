import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { cloneCurve, type TriggerCurve } from '../domain/curves';
import { MacroProfileSchema, type MacroProfile } from '../domain/macros';
import {
  DeviceManifestSchema,
  MAX_CUSTOM_MANIFESTS,
  type DeviceManifest,
} from '../domain/manifests';
import { ProfileSchema, type Profile } from '../domain/schemas';

export const PROFILE_DB_NAME = 'open2c';
const PROFILE_DB_VERSION = 3;
const PROFILE_STORE = 'profiles';
const MACRO_STORE = 'macros';
const MANIFEST_STORE = 'manifests';

interface Open2cDatabase extends DBSchema {
  profiles: {
    key: string;
    value: Profile;
  };
  macros: {
    key: string;
    value: MacroProfile;
  };
  manifests: {
    key: string;
    value: DeviceManifest;
  };
}
export interface LoadedManifests {
  manifests: DeviceManifest[];
  skipped: number;
}
export interface LoadedProfiles {
  profiles: Profile[];
  skipped: number;
}
export interface LoadedMacros {
  macros: MacroProfile[];
  skipped: number;
}

const DEFAULT_PROFILE_SEEDS: ReadonlyArray<{ name: string; curve: TriggerCurve }> = [
  { name: 'Linear', curve: { kind: 'linear' } },
  { name: 'Hair-trigger', curve: { kind: 'aggressive' } },
  { name: 'Progressive', curve: { kind: 'progressive' } },
];

/** The 3 local profiles created on first open and on reset to defaults. */
export function createDefaultProfiles(now = new Date()): Profile[] {
  const timestamp = now.toISOString();
  return DEFAULT_PROFILE_SEEDS.map((seed) => ({
    id: crypto.randomUUID(),
    name: seed.name,
    curve: cloneCurve(seed.curve),
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function requireIndexedDb(): void {
  if (!isIndexedDbAvailable()) {
    throw new Error('IndexedDB is not available in this browser.');
  }
}

async function openProfileDb(): Promise<IDBPDatabase<Open2cDatabase>> {
  requireIndexedDb();
  return openDB<Open2cDatabase>(PROFILE_DB_NAME, PROFILE_DB_VERSION, {
    upgrade(database, oldVersion, _newVersion, transaction) {
      if (oldVersion < 1) {
        database.createObjectStore(PROFILE_STORE, { keyPath: 'id' });
        const store = transaction.objectStore(PROFILE_STORE);
        for (const profile of createDefaultProfiles()) {
          store.put(profile);
        }
      }
      if (oldVersion < 2) {
        database.createObjectStore(MACRO_STORE, { keyPath: 'id' });
      }
      if (oldVersion < 3) {
        database.createObjectStore(MANIFEST_STORE, { keyPath: 'id' });
      }
    },
  });
}

/** Reads all profiles and validates each record. Invalid rows are skipped and counted. */
export async function loadProfiles(): Promise<LoadedProfiles> {
  const db = await openProfileDb();
  try {
    const rows: unknown[] = await db.getAll(PROFILE_STORE);
    const profiles: Profile[] = [];
    let skipped = 0;
    for (const row of rows) {
      const parsed = ProfileSchema.safeParse(row);
      if (parsed.success) {
        profiles.push(parsed.data);
      } else {
        skipped += 1;
      }
    }
    profiles.sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.name.localeCompare(right.name),
    );
    return { profiles, skipped };
  } finally {
    db.close();
  }
}

/** Validates and saves one profile. Throws when the data is invalid. */
export async function saveProfile(input: unknown): Promise<Profile> {
  const profile = ProfileSchema.parse(input);
  const db = await openProfileDb();
  try {
    await db.put(PROFILE_STORE, profile);
    return profile;
  } finally {
    db.close();
  }
}

export async function deleteProfile(id: string): Promise<void> {
  const db = await openProfileDb();
  try {
    await db.delete(PROFILE_STORE, id);
  } finally {
    db.close();
  }
}

/**
 * Validates every profile first, then inserts them in one transaction. Existing
 * profiles are never overwritten: an imported profile with a known id gets a new UUID.
 */
export async function insertProfiles(inputs: readonly unknown[]): Promise<Profile[]> {
  const profiles = inputs.map((input) => ProfileSchema.parse(input));
  if (profiles.length === 0) {
    return [];
  }
  const db = await openProfileDb();
  try {
    const transaction = db.transaction(PROFILE_STORE, 'readwrite');
    const existingIds = new Set<string>(await transaction.store.getAllKeys());
    const saved: Profile[] = [];
    for (const profile of profiles) {
      let next = profile;
      if (existingIds.has(profile.id)) {
        let newId = crypto.randomUUID();
        while (existingIds.has(newId)) {
          newId = crypto.randomUUID();
        }
        next = { ...profile, id: newId };
      }
      existingIds.add(next.id);
      await transaction.store.put(next);
      saved.push(next);
    }
    await transaction.done;
    return saved;
  } finally {
    db.close();
  }
}

/** Validates every profile first, then replaces the whole store in one transaction. */
export async function replaceProfiles(inputs: readonly unknown[]): Promise<Profile[]> {
  const profiles = inputs.map((input) => ProfileSchema.parse(input));
  const db = await openProfileDb();
  try {
    const transaction = db.transaction(PROFILE_STORE, 'readwrite');
    await transaction.store.clear();
    for (const profile of profiles) {
      await transaction.store.put(profile);
    }
    await transaction.done;
    return profiles;
  } finally {
    db.close();
  }
}

/** Reads all local macro profiles and validates each record. Invalid rows are skipped. */
export async function loadMacros(): Promise<LoadedMacros> {
  const db = await openProfileDb();
  try {
    const rows: unknown[] = await db.getAll(MACRO_STORE);
    const macros: MacroProfile[] = [];
    let skipped = 0;
    for (const row of rows) {
      const parsed = MacroProfileSchema.safeParse(row);
      if (parsed.success) {
        macros.push(parsed.data);
      } else {
        skipped += 1;
      }
    }
    macros.sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.name.localeCompare(right.name),
    );
    return { macros, skipped };
  } finally {
    db.close();
  }
}

/** Validates and saves one macro profile. Throws when the data is invalid. */
export async function saveMacro(input: unknown): Promise<MacroProfile> {
  const macro = MacroProfileSchema.parse(input);
  const db = await openProfileDb();
  try {
    await db.put(MACRO_STORE, macro);
    return macro;
  } finally {
    db.close();
  }
}

export async function deleteMacro(id: string): Promise<void> {
  const db = await openProfileDb();
  try {
    await db.delete(MACRO_STORE, id);
  } finally {
    db.close();
  }
}

/** Reads all custom device manifests and validates each record. Invalid rows are skipped. */
export async function loadManifests(): Promise<LoadedManifests> {
  const db = await openProfileDb();
  try {
    const rows: unknown[] = await db.getAll(MANIFEST_STORE);
    const manifests: DeviceManifest[] = [];
    let skipped = 0;
    for (const row of rows) {
      const parsed = DeviceManifestSchema.safeParse(row);
      if (parsed.success && parsed.data.origin === 'custom') {
        manifests.push(parsed.data);
      } else {
        skipped += 1;
      }
    }
    manifests.sort((left, right) => left.name.localeCompare(right.name));
    return { manifests, skipped };
  } finally {
    db.close();
  }
}

/** Validates and saves one custom manifest. Throws when invalid or over the cap. */
export async function saveManifest(input: unknown): Promise<DeviceManifest> {
  const manifest = DeviceManifestSchema.parse(input);
  if (manifest.origin !== 'custom') {
    throw new Error('Only custom manifests can be stored locally.');
  }
  const db = await openProfileDb();
  try {
    const existing = await db.getAllKeys(MANIFEST_STORE);
    if (!existing.includes(manifest.id) && existing.length >= MAX_CUSTOM_MANIFESTS) {
      throw new Error(`At most ${MAX_CUSTOM_MANIFESTS} custom manifests can be stored.`);
    }
    await db.put(MANIFEST_STORE, manifest);
    return manifest;
  } finally {
    db.close();
  }
}

export async function deleteManifest(id: string): Promise<void> {
  const db = await openProfileDb();
  try {
    await db.delete(MANIFEST_STORE, id);
  } finally {
    db.close();
  }
}
