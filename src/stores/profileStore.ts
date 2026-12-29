import { create } from 'zustand';
import { cloneCurve, LINEAR_CURVE, type TriggerCurve } from '../domain/curves';
import { ProfileSchema, type Profile } from '../domain/schemas';
import {
  createDefaultProfiles,
  deleteProfile,
  loadProfiles,
  replaceProfiles,
  saveProfile,
} from '../lib/storage';

const LOAD_ERROR =
  'Local profiles are not available. Check that this browser allows IndexedDB storage. Curves still work as presets.';
const SAVE_ERROR =
  'Could not save local profiles. Check that this browser allows IndexedDB storage.';
const NAME_ERROR = 'Enter a profile name between 1 and 60 characters.';

export interface ProfileStoreState {
  profiles: Profile[];
  activeProfileId: string | null;
  curve: TriggerCurve;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  warning: string | null;
  load: () => Promise<void>;
  create: (name: string, baseCurve: TriggerCurve) => Promise<boolean>;
  rename: (id: string, name: string) => Promise<boolean>;
  apply: (id: string) => void;
  remove: (id: string) => Promise<boolean>;
  resetDefaults: () => Promise<boolean>;
  setCurve: (curve: TriggerCurve) => void;
  resetCurve: () => void;
}

export function createInitialProfileState(): Pick<
  ProfileStoreState,
  'profiles' | 'activeProfileId' | 'curve' | 'loaded' | 'loading' | 'error' | 'warning'
> {
  return {
    profiles: [],
    activeProfileId: null,
    curve: cloneCurve(LINEAR_CURVE),
    loaded: false,
    loading: false,
    error: null,
    warning: null,
  };
}

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  ...createInitialProfileState(),

  load: async () => {
    if (get().loading || get().loaded) {
      return;
    }
    set({ loading: true, error: null });
    try {
      const { profiles, skipped } = await loadProfiles();
      set({
        profiles,
        loaded: true,
        loading: false,
        warning:
          skipped > 0
            ? `${skipped} stored ${skipped === 1 ? 'profile was' : 'profiles were'} skipped because the data was not valid.`
            : null,
      });
    } catch {
      set({
        profiles: [],
        loaded: true,
        loading: false,
        error: LOAD_ERROR,
        warning: null,
      });
    }
  },

  create: async (name, baseCurve) => {
    const now = new Date().toISOString();
    const parsed = ProfileSchema.safeParse({
      id: crypto.randomUUID(),
      name: name.trim(),
      curve: cloneCurve(baseCurve),
      createdAt: now,
      updatedAt: now,
    });
    if (!parsed.success) {
      set({ error: NAME_ERROR });
      return false;
    }
    try {
      const saved = await saveProfile(parsed.data);
      set({ profiles: [...get().profiles, saved], error: null });
      return true;
    } catch {
      set({ error: SAVE_ERROR });
      return false;
    }
  },

  rename: async (id, name) => {
    const existing = get().profiles.find((profile) => profile.id === id);
    if (!existing) {
      set({ error: 'Profile was not found.' });
      return false;
    }
    const parsed = ProfileSchema.safeParse({
      ...existing,
      name: name.trim(),
      updatedAt: new Date().toISOString(),
    });
    if (!parsed.success) {
      set({ error: NAME_ERROR });
      return false;
    }
    try {
      const saved = await saveProfile(parsed.data);
      set({
        profiles: get().profiles.map((profile) => (profile.id === id ? saved : profile)),
        error: null,
      });
      return true;
    } catch {
      set({ error: SAVE_ERROR });
      return false;
    }
  },

  apply: (id) => {
    const profile = get().profiles.find((item) => item.id === id);
    if (!profile) {
      return;
    }
    set({ activeProfileId: profile.id, curve: cloneCurve(profile.curve) });
  },

  remove: async (id) => {
    try {
      await deleteProfile(id);
    } catch {
      set({ error: SAVE_ERROR });
      return false;
    }
    const wasActive = get().activeProfileId === id;
    set({
      profiles: get().profiles.filter((profile) => profile.id !== id),
      ...(wasActive ? { activeProfileId: null, curve: cloneCurve(LINEAR_CURVE) } : {}),
      error: null,
    });
    return true;
  },

  resetDefaults: async () => {
    try {
      const profiles = await replaceProfiles(createDefaultProfiles());
      set({
        profiles,
        activeProfileId: null,
        curve: cloneCurve(LINEAR_CURVE),
        warning: null,
        error: null,
      });
      return true;
    } catch {
      set({ error: SAVE_ERROR });
      return false;
    }
  },

  setCurve: (curve) => {
    const nextCurve = cloneCurve(curve);
    const { activeProfileId, profiles } = get();
    const active = activeProfileId
      ? profiles.find((profile) => profile.id === activeProfileId)
      : undefined;
    if (!active) {
      set({ curve: nextCurve });
      return;
    }
    if (active.curve.kind === 'custom' && nextCurve.kind === 'custom') {
      const updated: Profile = {
        ...active,
        curve: nextCurve,
        updatedAt: new Date().toISOString(),
      };
      set({
        curve: nextCurve,
        profiles: profiles.map((profile) => (profile.id === active.id ? updated : profile)),
      });
      void saveProfile(updated).catch(() => {
        set({ error: SAVE_ERROR });
      });
      return;
    }
    const samePreset =
      nextCurve.kind !== 'custom' && nextCurve.kind === active.curve.kind;
    set(
      samePreset
        ? { curve: nextCurve }
        : { curve: nextCurve, activeProfileId: null },
    );
  },

  resetCurve: () => {
    get().setCurve(LINEAR_CURVE);
  },
}));
