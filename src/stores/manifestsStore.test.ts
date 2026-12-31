import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadManifests, PROFILE_DB_NAME } from '../lib/storage';
import { parseCustomManifestText, useManifestsStore } from './manifestsStore';

const VALID_CUSTOM = {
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
};

async function deleteTestDatabase(): Promise<void> {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(PROFILE_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await deleteTestDatabase();
  useManifestsStore.setState({ custom: [], loaded: false, skipped: 0, error: null });
});

describe('custom manifest parsing', () => {
  it('accepts a valid custom manifest draft', () => {
    const result = parseCustomManifestText(JSON.stringify(VALID_CUSTOM));
    expect(result.ok).toBe(true);
    expect(result.manifest?.id).toBe('custom-test-pad');
    expect(result.manifest?.capabilities.writeVerified).toBe(false);
  });

  it('rejects invalid JSON, non-custom origins, built-in ids, and writeVerified claims', () => {
    expect(parseCustomManifestText('{not json').ok).toBe(false);
    expect(parseCustomManifestText('').ok).toBe(false);
    expect(
      parseCustomManifestText(JSON.stringify({ ...VALID_CUSTOM, origin: 'builtin' })).reason,
    ).toContain('origin "custom"');
    expect(
      parseCustomManifestText(JSON.stringify({ ...VALID_CUSTOM, id: '8bitdo-u2c' })).reason,
    ).toContain('built-in');
    expect(
      parseCustomManifestText(
        JSON.stringify({
          ...VALID_CUSTOM,
          capabilities: { ...VALID_CUSTOM.capabilities, writeVerified: true },
        }),
      ).ok,
    ).toBe(false);
    expect(parseCustomManifestText(`{"pad":"${'x'.repeat(70 * 1024)}"}`).reason).toContain(
      '64 KiB',
    );
  });
});

describe('manifestsStore', () => {
  it('imports a custom manifest into IndexedDB and lists it', async () => {
    const result = await useManifestsStore
      .getState()
      .importManifestText(JSON.stringify(VALID_CUSTOM));

    expect(result.ok).toBe(true);
    expect(useManifestsStore.getState().custom.map((manifest) => manifest.id)).toEqual([
      'custom-test-pad',
    ]);
    expect((await loadManifests()).manifests.map((manifest) => manifest.id)).toEqual([
      'custom-test-pad',
    ]);
  });

  it('rejects built-in ids and writeVerified manifests without saving them', async () => {
    const builtinId = await useManifestsStore
      .getState()
      .importManifestText(JSON.stringify({ ...VALID_CUSTOM, id: '8bitdo-u2-wireless' }));
    expect(builtinId.ok).toBe(false);
    const writes = await useManifestsStore.getState().importManifestText(
      JSON.stringify({
        ...VALID_CUSTOM,
        capabilities: { ...VALID_CUSTOM.capabilities, writeVerified: true },
      }),
    );
    expect(writes.ok).toBe(false);
    expect(useManifestsStore.getState().custom).toEqual([]);
    expect((await loadManifests()).manifests).toEqual([]);
  });

  it('deletes a custom manifest and never deletes a built-in one', async () => {
    await useManifestsStore.getState().importManifestText(JSON.stringify(VALID_CUSTOM));
    await useManifestsStore.getState().removeCustom('8bitdo-u2c');
    expect(useManifestsStore.getState().custom).toHaveLength(1);

    await useManifestsStore.getState().removeCustom('custom-test-pad');
    expect(useManifestsStore.getState().custom).toEqual([]);
    expect((await loadManifests()).manifests).toEqual([]);
  });

  it('loads persisted custom manifests and counts invalid rows', async () => {
    await useManifestsStore.getState().importManifestText(JSON.stringify(VALID_CUSTOM));
    const db = await openDB(PROFILE_DB_NAME, 3);
    try {
      await db.put('manifests', { id: 'broken', name: '' });
    } finally {
      db.close();
    }
    useManifestsStore.setState({ custom: [], loaded: false, skipped: 0 });

    await useManifestsStore.getState().load();

    expect(useManifestsStore.getState().custom.map((manifest) => manifest.id)).toEqual([
      'custom-test-pad',
    ]);
    expect(useManifestsStore.getState().skipped).toBe(1);
  });
});
