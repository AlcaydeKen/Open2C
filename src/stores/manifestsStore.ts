import { create } from 'zustand';
import {
  DeviceManifestSchema,
  MAX_MANIFEST_FILE_BYTES,
  type DeviceManifest,
} from '../domain/manifests';
import { BUILTIN_MANIFESTS, isBuiltinManifestId } from '../device/manifests/builtin';
import {
  deleteManifest,
  loadManifests,
  saveManifest,
} from '../lib/storage';

export interface ManifestImportResult {
  ok: boolean;
  manifest?: DeviceManifest;
  reason?: string;
}

interface ManifestsState {
  builtin: readonly DeviceManifest[];
  custom: DeviceManifest[];
  loaded: boolean;
  skipped: number;
  error: string | null;
  load: () => Promise<void>;
  importManifestText: (text: string) => Promise<ManifestImportResult>;
  removeCustom: (id: string) => Promise<void>;
}

/** Parses and validates a custom device-manifest JSON file. Pure validation, no storage. */
export function parseCustomManifestText(text: string): ManifestImportResult {
  if (typeof text !== 'string' || text.length === 0) {
    return { ok: false, reason: 'Manifest file is empty.' };
  }
  if (new TextEncoder().encode(text).length > MAX_MANIFEST_FILE_BYTES) {
    return { ok: false, reason: 'Manifest file is larger than 64 KiB.' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'Manifest file is not valid JSON.' };
  }
  const parsed = DeviceManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      reason: issue ? `Manifest is invalid: ${issue.message}` : 'Manifest is invalid.',
    };
  }
  const manifest = parsed.data;
  if (manifest.origin !== 'custom') {
    return { ok: false, reason: 'Imported manifests must use origin "custom".' };
  }
  if (isBuiltinManifestId(manifest.id)) {
    return { ok: false, reason: 'Manifest id matches a built-in manifest.' };
  }
  return { ok: true, manifest };
}

export const useManifestsStore = create<ManifestsState>((set) => ({
  builtin: BUILTIN_MANIFESTS,
  custom: [],
  loaded: false,
  skipped: 0,
  error: null,

  load: async () => {
    try {
      if (typeof indexedDB === 'undefined') {
        set({ loaded: true, custom: [], skipped: 0, error: null });
        return;
      }
      const loaded = await loadManifests();
      set({
        custom: loaded.manifests,
        skipped: loaded.skipped,
        loaded: true,
        error: null,
      });
    } catch (error) {
      set({
        loaded: true,
        error: error instanceof Error ? error.message : 'Could not load custom manifests.',
      });
    }
  },

  importManifestText: async (text: string) => {
    const result = parseCustomManifestText(text);
    if (!result.ok || !result.manifest) {
      return result;
    }
    try {
      const saved = await saveManifest(result.manifest);
      set((state) => ({
        custom: [...state.custom.filter((item) => item.id !== saved.id), saved].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
        error: null,
      }));
      return { ok: true, manifest: saved };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : 'Could not save the manifest.',
      };
    }
  },

  removeCustom: async (id: string) => {
    if (isBuiltinManifestId(id)) {
      return;
    }
    try {
      await deleteManifest(id);
      set((state) => ({
        custom: state.custom.filter((manifest) => manifest.id !== id),
        error: null,
      }));
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not delete the manifest.' });
    }
  },
}));

export function getCustomManifests(): DeviceManifest[] {
  return useManifestsStore.getState().custom;
}

export function getAllManifests(): DeviceManifest[] {
  const state = useManifestsStore.getState();
  return [...state.builtin, ...state.custom];
}
