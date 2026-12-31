import { create } from 'zustand';
import {
  createEmptyMacroProfile,
  MacroProfileSchema,
  type MacroProfile,
} from '../domain/macros';
import { deleteMacro, loadMacros, saveMacro } from '../lib/storage';

const LOAD_ERROR =
  'Local macros are not available. Check that this browser allows IndexedDB storage. The editor still works in memory.';
const SAVE_ERROR =
  'Could not save local macros. Check that this browser allows IndexedDB storage. The editor still works in memory.';
const NAME_ERROR = 'Enter a macro name between 1 and 60 characters.';

export interface MacroStoreState {
  macros: MacroProfile[];
  activeMacroId: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  warning: string | null;
  validationError: string | null;
  load: () => Promise<void>;
  create: () => Promise<MacroProfile | null>;
  update: (profile: MacroProfile) => Promise<boolean>;
  rename: (id: string, name: string) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  setActive: (id: string | null) => void;
  clearValidationError: () => void;
  clearError: () => void;
}

export function createInitialMacroState(): Pick<
  MacroStoreState,
  'macros' | 'activeMacroId' | 'loaded' | 'loading' | 'error' | 'warning' | 'validationError'
> {
  return {
    macros: [],
    activeMacroId: null,
    loaded: false,
    loading: false,
    error: null,
    warning: null,
    validationError: null,
  };
}

function nextMacroName(existing: readonly MacroProfile[]): string {
  const names = new Set(existing.map((macro) => macro.name));
  if (!names.has('New macro')) {
    return 'New macro';
  }
  let index = 2;
  while (names.has(`New macro ${index}`)) {
    index += 1;
  }
  return `New macro ${index}`;
}

export const useMacroStore = create<MacroStoreState>((set, get) => ({
  ...createInitialMacroState(),

  load: async () => {
    if (get().loading || get().loaded) {
      return;
    }
    set({ loading: true, error: null });
    try {
      const { macros, skipped } = await loadMacros();
      const previousActive = get().activeMacroId;
      const activeMacroId =
        previousActive && macros.some((macro) => macro.id === previousActive)
          ? previousActive
          : (macros[0]?.id ?? null);
      set({
        macros,
        activeMacroId,
        loaded: true,
        loading: false,
        warning:
          skipped > 0
            ? `${skipped} stored ${skipped === 1 ? 'macro was' : 'macros were'} skipped because the data was not valid.`
            : null,
      });
    } catch {
      set({
        macros: [],
        activeMacroId: null,
        loaded: true,
        loading: false,
        error: LOAD_ERROR,
        warning: null,
      });
    }
  },

  create: async () => {
    const profile = createEmptyMacroProfile({ name: nextMacroName(get().macros) });
    const parsed = MacroProfileSchema.safeParse(profile);
    if (!parsed.success) {
      set({ validationError: 'Could not create a new macro.' });
      return null;
    }
    const created = parsed.data;
    set({
      macros: [...get().macros, created],
      activeMacroId: created.id,
      validationError: null,
    });
    try {
      await saveMacro(created);
      set({ error: null });
    } catch {
      set({ error: SAVE_ERROR });
    }
    return created;
  },

  update: async (profile) => {
    const candidate = { ...profile, updatedAt: new Date().toISOString() };
    const parsed = MacroProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      set({
        validationError: parsed.error.issues[0]?.message ?? 'This macro is not valid.',
      });
      return false;
    }
    const saved = parsed.data;
    const existing = get().macros;
    const found = existing.some((macro) => macro.id === saved.id);
    set({
      macros: found
        ? existing.map((macro) => (macro.id === saved.id ? saved : macro))
        : [...existing, saved],
      validationError: null,
    });
    try {
      await saveMacro(saved);
      set({ error: null });
    } catch {
      set({ error: SAVE_ERROR });
    }
    return true;
  },

  rename: async (id, name) => {
    const existing = get().macros.find((macro) => macro.id === id);
    if (!existing) {
      set({ validationError: 'Macro was not found.' });
      return false;
    }
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      set({ validationError: NAME_ERROR });
      return false;
    }
    return get().update({ ...existing, name: trimmed });
  },

  remove: async (id) => {
    try {
      await deleteMacro(id);
      set({ error: null });
    } catch {
      set({ error: SAVE_ERROR });
    }
    const remaining = get().macros.filter((macro) => macro.id !== id);
    const wasActive = get().activeMacroId === id;
    set({
      macros: remaining,
      ...(wasActive ? { activeMacroId: remaining[0]?.id ?? null } : {}),
      validationError: null,
    });
    return true;
  },

  setActive: (id) => {
    const exists = id === null || get().macros.some((macro) => macro.id === id);
    set({
      activeMacroId: exists ? id : get().activeMacroId,
      validationError: null,
    });
  },

  clearValidationError: () => set({ validationError: null }),
  clearError: () => set({ error: null }),
}));
