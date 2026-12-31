import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyMacroProfile, type MacroProfile } from '../domain/macros';
import { loadMacros, PROFILE_DB_NAME } from '../lib/storage';
import { createInitialMacroState, useMacroStore } from './macroStore';

async function deleteTestDatabase(): Promise<void> {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(PROFILE_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

function makeMacro(overrides: Partial<MacroProfile> = {}): MacroProfile {
  const timestamp = '2026-12-31T10:00:00.000Z';
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    name: 'Saved macro',
    durationFrames: 120,
    loopMode: 'once',
    loopCount: 1,
    steps: [{ kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 }],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

beforeEach(async () => {
  await deleteTestDatabase();
  useMacroStore.setState(createInitialMacroState());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('macroStore', () => {
  it('loads empty storage and creates a persisted active macro', async () => {
    await useMacroStore.getState().load();
    expect(useMacroStore.getState().loaded).toBe(true);
    expect(useMacroStore.getState().macros).toEqual([]);

    const created = await useMacroStore.getState().create();
    expect(created).not.toBeNull();
    expect(useMacroStore.getState().activeMacroId).toBe(created?.id);
    expect(useMacroStore.getState().macros).toHaveLength(1);
    expect(useMacroStore.getState().error).toBeNull();

    const stored = await loadMacros();
    expect(stored.macros).toHaveLength(1);
    expect(stored.macros[0].name).toBe('New macro');

    useMacroStore.setState(createInitialMacroState());
    await useMacroStore.getState().load();
    expect(useMacroStore.getState().macros[0].id).toBe(created?.id);
    expect(useMacroStore.getState().activeMacroId).toBe(created?.id);
  });

  it('updates a valid macro in memory and persists it', async () => {
    const macro = makeMacro();
    await useMacroStore.getState().load();
    useMacroStore.setState({ ...createInitialMacroState(), macros: [macro], activeMacroId: macro.id, loaded: true });

    const ok = await useMacroStore.getState().update({
      ...macro,
      name: 'Updated macro',
      steps: [{ kind: 'button', button: 'b', startFrame: 30, durationFrames: 30 }],
    });

    expect(ok).toBe(true);
    expect(useMacroStore.getState().macros[0].name).toBe('Updated macro');
    expect(useMacroStore.getState().validationError).toBeNull();
    const stored = await loadMacros();
    expect(stored.macros[0].name).toBe('Updated macro');
  });

  it('rejects invalid edits with an inline error and keeps the last valid profile', async () => {
    const macro = makeMacro();
    await useMacroStore.getState().load();
    useMacroStore.setState({ ...createInitialMacroState(), macros: [macro], loaded: true });
    await useMacroStore.getState().update(macro);

    const lastValid = useMacroStore.getState().macros[0];
    const ok = await useMacroStore.getState().update({
      ...lastValid,
      steps: [
        { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
        { kind: 'button', button: 'a', startFrame: 20, durationFrames: 30 },
      ],
    });

    expect(ok).toBe(false);
    expect(useMacroStore.getState().macros).toEqual([lastValid]);
    expect(useMacroStore.getState().validationError).toContain('overlaps');
    const stored = await loadMacros();
    expect(stored.macros[0]).toEqual(lastValid);
  });

  it('renames with validation, deletes, and selects macros', async () => {
    const first = makeMacro();
    const second = makeMacro({
      id: '8d9e6679-7425-40de-944b-e07fc1f90ae7',
      name: 'Second macro',
      createdAt: '2026-12-31T10:05:00.000Z',
    });
    await useMacroStore.getState().load();
    useMacroStore.setState({
      ...createInitialMacroState(),
      macros: [first, second],
      activeMacroId: first.id,
      loaded: true,
    });

    expect(await useMacroStore.getState().rename(first.id, '   ')).toBe(false);
    expect(useMacroStore.getState().validationError).toContain('1 and 60');
    expect(useMacroStore.getState().macros[0].name).toBe('Saved macro');

    expect(await useMacroStore.getState().rename(first.id, 'Renamed')).toBe(true);
    expect(useMacroStore.getState().macros[0].name).toBe('Renamed');
    expect(useMacroStore.getState().validationError).toBeNull();

    useMacroStore.getState().setActive(second.id);
    expect(useMacroStore.getState().activeMacroId).toBe(second.id);
    useMacroStore.getState().setActive('missing');
    expect(useMacroStore.getState().activeMacroId).toBe(second.id);

    await useMacroStore.getState().remove(second.id);
    expect(useMacroStore.getState().macros).toHaveLength(1);
    expect(useMacroStore.getState().activeMacroId).toBe(first.id);
  });

  it('keeps the editor usable in memory when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);

    await useMacroStore.getState().load();
    expect(useMacroStore.getState().loaded).toBe(true);
    expect(useMacroStore.getState().error).toContain('Local macros are not available');

    const created = await useMacroStore.getState().create();
    expect(created).not.toBeNull();
    expect(useMacroStore.getState().macros).toHaveLength(1);
    expect(useMacroStore.getState().error).toContain('Could not save local macros');

    const ok = await useMacroStore.getState().update({ ...created!, name: 'In-memory macro' });
    expect(ok).toBe(true);
    expect(useMacroStore.getState().macros[0].name).toBe('In-memory macro');
    expect(useMacroStore.getState().error).toContain('Could not save local macros');
  });

  it('creates unique default names', async () => {
    const first = await useMacroStore.getState().create();
    const second = await useMacroStore.getState().create();
    expect(first?.name).toBe('New macro');
    expect(second?.name).toBe('New macro 2');
    expect(createEmptyMacroProfile().name).toBe('New macro');
  });
});
