import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TriggerCurve } from '../domain/curves';
import type { Profile } from '../domain/schemas';
import * as storage from '../lib/storage';
import { createInitialProfileState, useProfileStore } from './profileStore';

vi.mock('../lib/storage', () => ({
  loadProfiles: vi.fn(),
  saveProfile: vi.fn(),
  deleteProfile: vi.fn(),
  insertProfiles: vi.fn(),
  replaceProfiles: vi.fn(),
  createDefaultProfiles: vi.fn(),
}));

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ID3 = '33333333-3333-4333-8333-333333333333';
const TIMESTAMP = '2026-12-29T10:00:00.000Z';

function makeProfile(id: string, name: string, curve: TriggerCurve = { kind: 'linear' }): Profile {
  return { id, name, curve, createdAt: TIMESTAMP, updatedAt: TIMESTAMP };
}

const linearProfile = makeProfile(ID1, 'Linear');
const aggressiveProfile = makeProfile(ID2, 'Hair-trigger', { kind: 'aggressive' });
const progressiveProfile = makeProfile(ID3, 'Progressive', { kind: 'progressive' });
const customProfile = makeProfile(ID2, 'My custom', {
  kind: 'custom',
  points: [
    { x: 0, y: 0 },
    { x: 0.5, y: 0.5 },
    { x: 1, y: 1 },
  ],
});

const defaultProfiles = [linearProfile, aggressiveProfile, progressiveProfile];

beforeEach(() => {
  vi.clearAllMocks();
  useProfileStore.setState(createInitialProfileState());
  vi.mocked(storage.loadProfiles).mockResolvedValue({ profiles: defaultProfiles, skipped: 0 });
  vi.mocked(storage.saveProfile).mockImplementation(async (input: unknown) => input as Profile);
  vi.mocked(storage.deleteProfile).mockResolvedValue(undefined);
  vi.mocked(storage.replaceProfiles).mockImplementation(async (inputs: readonly unknown[]) =>
    inputs.map((input) => input as Profile),
  );
  vi.mocked(storage.insertProfiles).mockImplementation(async (inputs: readonly unknown[]) =>
    inputs.map((input) => input as Profile),
  );
  vi.mocked(storage.createDefaultProfiles).mockReturnValue(defaultProfiles);
});

describe('profileStore load', () => {
  it('loads profiles once and shows a warning for skipped records', async () => {
    vi.mocked(storage.loadProfiles).mockResolvedValue({
      profiles: defaultProfiles,
      skipped: 1,
    });

    await useProfileStore.getState().load();

    const state = useProfileStore.getState();
    expect(state.profiles).toEqual(defaultProfiles);
    expect(state.loaded).toBe(true);
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
    expect(state.warning).toContain('1 stored profile was skipped');

    await useProfileStore.getState().load();
    expect(storage.loadProfiles).toHaveBeenCalledTimes(1);
  });

  it('uses plural text when several records were skipped', async () => {
    vi.mocked(storage.loadProfiles).mockResolvedValue({ profiles: [], skipped: 2 });

    await useProfileStore.getState().load();

    expect(useProfileStore.getState().warning).toContain('2 stored profiles were skipped');
  });

  it('keeps the visualizer usable when storage fails', async () => {
    vi.mocked(storage.loadProfiles).mockRejectedValue(new Error('blocked'));

    await useProfileStore.getState().load();

    const state = useProfileStore.getState();
    expect(state.profiles).toEqual([]);
    expect(state.loaded).toBe(true);
    expect(state.error).toContain('IndexedDB');
    expect(state.curve).toEqual({ kind: 'linear' });
  });
});

describe('profileStore create and rename', () => {
  it('creates a profile with a trimmed name and the chosen curve', async () => {
    const ok = await useProfileStore.getState().create('  New curve  ', { kind: 'progressive' });

    expect(ok).toBe(true);
    const saved = vi.mocked(storage.saveProfile).mock.calls[0][0] as Profile;
    expect(saved.name).toBe('New curve');
    expect(saved.curve).toEqual({ kind: 'progressive' });
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(useProfileStore.getState().profiles).toEqual([saved]);
    expect(useProfileStore.getState().error).toBeNull();
  });

  it('rejects an empty or too-long profile name without saving', async () => {
    const store = useProfileStore.getState();

    expect(await store.create('   ', { kind: 'linear' })).toBe(false);
    expect(useProfileStore.getState().error).toContain('profile name');
    expect(await store.create('a'.repeat(61), { kind: 'linear' })).toBe(false);
    expect(storage.saveProfile).not.toHaveBeenCalled();
  });

  it('reports a save failure and keeps the list unchanged', async () => {
    vi.mocked(storage.saveProfile).mockRejectedValue(new Error('full'));

    const ok = await useProfileStore.getState().create('New curve', { kind: 'linear' });

    expect(ok).toBe(false);
    expect(useProfileStore.getState().profiles).toEqual([]);
    expect(useProfileStore.getState().error).toContain('Could not save');
  });

  it('renames a profile and keeps its curve', async () => {
    useProfileStore.setState({ profiles: [linearProfile, customProfile], loaded: true });

    const ok = await useProfileStore.getState().rename(ID2, '  Renamed  ');

    expect(ok).toBe(true);
    const state = useProfileStore.getState();
    const renamed = state.profiles.find((profile) => profile.id === ID2);
    expect(renamed?.name).toBe('Renamed');
    expect(renamed?.curve).toEqual(customProfile.curve);
    expect(renamed?.createdAt).toBe(TIMESTAMP);
    expect(renamed?.updatedAt).not.toBe(TIMESTAMP);
  });

  it('rejects a rename with an invalid name or unknown id', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    const store = useProfileStore.getState();

    expect(await store.rename(ID1, ' ')).toBe(false);
    expect(useProfileStore.getState().profiles[0].name).toBe('Linear');
    expect(await store.rename(ID3, 'Other')).toBe(false);
    expect(storage.saveProfile).not.toHaveBeenCalled();
  });

  it('reports a rename save failure', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    vi.mocked(storage.saveProfile).mockRejectedValue(new Error('full'));

    expect(await useProfileStore.getState().rename(ID1, 'Other')).toBe(false);
    expect(useProfileStore.getState().error).toContain('Could not save');
    expect(useProfileStore.getState().profiles[0].name).toBe('Linear');
  });
});

describe('profileStore apply and remove', () => {
  it('applies a profile curve to the visualizer as a copy', () => {
    useProfileStore.setState({ profiles: [linearProfile, customProfile], loaded: true });

    useProfileStore.getState().apply(ID2);

    const state = useProfileStore.getState();
    expect(state.activeProfileId).toBe(ID2);
    expect(state.curve).toEqual(customProfile.curve);
    expect(state.curve).not.toBe(customProfile.curve);
  });

  it('ignores an unknown profile id on apply', () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });

    useProfileStore.getState().apply(ID3);

    expect(useProfileStore.getState().activeProfileId).toBeNull();
    expect(useProfileStore.getState().curve).toEqual({ kind: 'linear' });
  });

  it('deletes a profile and keeps the active one when another profile is removed', async () => {
    useProfileStore.setState({ profiles: [linearProfile, progressiveProfile], loaded: true });
    useProfileStore.getState().apply(ID1);

    const ok = await useProfileStore.getState().remove(ID3);

    expect(ok).toBe(true);
    expect(storage.deleteProfile).toHaveBeenCalledWith(ID3);
    const state = useProfileStore.getState();
    expect(state.profiles).toEqual([linearProfile]);
    expect(state.activeProfileId).toBe(ID1);
    expect(state.curve).toEqual({ kind: 'linear' });
  });

  it('falls back to Linear when the active profile is deleted', async () => {
    useProfileStore.setState({ profiles: [aggressiveProfile], loaded: true });
    useProfileStore.getState().apply(ID2);
    expect(useProfileStore.getState().curve).toEqual({ kind: 'aggressive' });

    await useProfileStore.getState().remove(ID2);

    const state = useProfileStore.getState();
    expect(state.profiles).toEqual([]);
    expect(state.activeProfileId).toBeNull();
    expect(state.curve).toEqual({ kind: 'linear' });
  });

  it('reports a delete failure and keeps the profile', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    vi.mocked(storage.deleteProfile).mockRejectedValue(new Error('blocked'));

    const ok = await useProfileStore.getState().remove(ID1);

    expect(ok).toBe(false);
    expect(useProfileStore.getState().profiles).toEqual([linearProfile]);
    expect(useProfileStore.getState().error).toContain('Could not save');
  });
});

describe('profileStore reset and curve changes', () => {
  it('resets to the 3 defaults and clears the active profile', async () => {
    useProfileStore.setState({
      profiles: [customProfile],
      activeProfileId: ID2,
      curve: customProfile.curve,
      loaded: true,
      warning: '2 stored profiles were skipped',
    });

    const ok = await useProfileStore.getState().resetDefaults();

    expect(ok).toBe(true);
    expect(storage.replaceProfiles).toHaveBeenCalledWith(defaultProfiles);
    const state = useProfileStore.getState();
    expect(state.profiles).toEqual(defaultProfiles);
    expect(state.activeProfileId).toBeNull();
    expect(state.curve).toEqual({ kind: 'linear' });
    expect(state.warning).toBeNull();
    expect(state.error).toBeNull();
  });

  it('reports a reset failure and keeps the current profiles', async () => {
    useProfileStore.setState({ profiles: [customProfile], loaded: true });
    vi.mocked(storage.replaceProfiles).mockRejectedValue(new Error('full'));

    const ok = await useProfileStore.getState().resetDefaults();

    expect(ok).toBe(false);
    expect(useProfileStore.getState().profiles).toEqual([customProfile]);
    expect(useProfileStore.getState().error).toContain('Could not save');
  });

  it('updates the working curve when no profile is active', () => {
    useProfileStore.getState().setCurve({ kind: 'progressive' });

    expect(useProfileStore.getState().curve).toEqual({ kind: 'progressive' });
    expect(useProfileStore.getState().activeProfileId).toBeNull();
  });

  it('keeps the active profile when selecting the same preset', () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    useProfileStore.getState().apply(ID1);

    useProfileStore.getState().setCurve({ kind: 'linear' });

    expect(useProfileStore.getState().activeProfileId).toBe(ID1);
  });

  it('clears the active profile when selecting a different preset', () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    useProfileStore.getState().apply(ID1);

    useProfileStore.getState().setCurve({ kind: 'progressive' });

    const state = useProfileStore.getState();
    expect(state.curve).toEqual({ kind: 'progressive' });
    expect(state.activeProfileId).toBeNull();
  });

  it('saves custom point edits to the active custom profile', async () => {
    useProfileStore.setState({ profiles: [customProfile], loaded: true });
    useProfileStore.getState().apply(ID2);
    const points = [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.5 },
      { x: 1, y: 1 },
    ];

    useProfileStore.getState().setCurve({ kind: 'custom', points });

    const state = useProfileStore.getState();
    expect(state.curve).toEqual({ kind: 'custom', points });
    expect(state.profiles[0].curve).toEqual({ kind: 'custom', points });
    expect(state.activeProfileId).toBe(ID2);
    expect(storage.saveProfile).toHaveBeenCalledTimes(1);
    expect((vi.mocked(storage.saveProfile).mock.calls[0][0] as Profile).curve).toEqual({
      kind: 'custom',
      points,
    });
    await Promise.resolve();
    expect(useProfileStore.getState().error).toBeNull();
  });

  it('shows an error when saving a custom point edit fails', async () => {
    useProfileStore.setState({ profiles: [customProfile], loaded: true });
    useProfileStore.getState().apply(ID2);
    vi.mocked(storage.saveProfile).mockRejectedValue(new Error('full'));

    useProfileStore.getState().setCurve({
      kind: 'custom',
      points: [
        { x: 0, y: 0 },
        { x: 0.25, y: 0.5 },
        { x: 1, y: 1 },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(useProfileStore.getState().error).toContain('Could not save');
  });

  it('resets the curve to Linear and clears a non-linear active profile', () => {
    useProfileStore.setState({ profiles: [aggressiveProfile], loaded: true });
    useProfileStore.getState().apply(ID2);

    useProfileStore.getState().resetCurve();

    const state = useProfileStore.getState();
    expect(state.curve).toEqual({ kind: 'linear' });
    expect(state.activeProfileId).toBeNull();
  });
});

describe('profileStore remap', () => {
  it('asks the user to apply a profile when none is active', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });

    const ok = await useProfileStore.getState().setRemap([{ from: 'a', to: 'b' }]);

    expect(ok).toBe(false);
    expect(useProfileStore.getState().error).toContain('Apply a profile');
    expect(storage.saveProfile).not.toHaveBeenCalled();
  });

  it('saves a valid remap to the active profile and updates updatedAt', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    useProfileStore.getState().apply(ID1);

    const ok = await useProfileStore.getState().setRemap([{ from: 'a', to: 'b' }]);

    expect(ok).toBe(true);
    const saved = vi.mocked(storage.saveProfile).mock.calls[0][0] as Profile;
    expect(saved.remap).toEqual([{ from: 'a', to: 'b' }]);
    expect(saved.updatedAt).not.toBe(TIMESTAMP);
    expect(saved.curve).toEqual({ kind: 'linear' });
    expect(useProfileStore.getState().profiles[0].remap).toEqual([{ from: 'a', to: 'b' }]);
    expect(useProfileStore.getState().activeProfileId).toBe(ID1);
  });

  it('removes the remap field when reset to identity', async () => {
    useProfileStore.setState({
      profiles: [{ ...linearProfile, remap: [{ from: 'a', to: 'b' }] }],
      loaded: true,
    });
    useProfileStore.getState().apply(ID1);

    const ok = await useProfileStore.getState().setRemap([]);

    expect(ok).toBe(true);
    const saved = vi.mocked(storage.saveProfile).mock.calls[0][0] as Profile;
    expect(saved).not.toHaveProperty('remap');
  });

  it('skips saving when the remap does not change', async () => {
    useProfileStore.setState({
      profiles: [{ ...linearProfile, remap: [{ from: 'a', to: 'b' }] }],
      loaded: true,
    });
    useProfileStore.getState().apply(ID1);

    const ok = await useProfileStore.getState().setRemap([{ from: 'a', to: 'b' }]);

    expect(ok).toBe(true);
    expect(storage.saveProfile).not.toHaveBeenCalled();
  });

  it('rejects a one-to-many remap without saving', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    useProfileStore.getState().apply(ID1);

    const ok = await useProfileStore
      .getState()
      .setRemap([
        { from: 'a', to: 'b' },
        { from: 'x', to: 'b' },
      ]);

    expect(ok).toBe(false);
    expect(useProfileStore.getState().error).toContain('unique');
    expect(storage.saveProfile).not.toHaveBeenCalled();
  });

  it('reports a remap save failure and leaves the profile unchanged', async () => {
    useProfileStore.setState({ profiles: [linearProfile], loaded: true });
    useProfileStore.getState().apply(ID1);
    vi.mocked(storage.saveProfile).mockRejectedValue(new Error('full'));

    const ok = await useProfileStore.getState().setRemap([{ from: 'a', to: 'b' }]);

    expect(ok).toBe(false);
    expect(useProfileStore.getState().error).toContain('Could not save');
    expect(useProfileStore.getState().profiles[0]).toEqual(linearProfile);
  });
});

describe('profileStore import', () => {
  const imported = makeProfile(ID2, 'Imported', { kind: 'progressive' });
  const importJson = JSON.stringify({
    format: 'open2c-profiles',
    version: 1,
    exportedAt: TIMESTAMP,
    profiles: [imported],
  });

  it('imports valid profiles and appends them without changing the active profile', async () => {
    useProfileStore.setState({ profiles: [linearProfile], activeProfileId: ID1, loaded: true });
    vi.mocked(storage.insertProfiles).mockResolvedValue([
      { ...imported, id: ID3, name: 'Renamed on collision' },
    ]);

    const outcome = await useProfileStore.getState().importProfiles(importJson);

    expect(outcome).toEqual({ ok: true, imported: 1 });
    expect(storage.insertProfiles).toHaveBeenCalledWith([imported]);
    const state = useProfileStore.getState();
    expect(state.profiles).toHaveLength(2);
    expect(state.profiles[1].id).toBe(ID3);
    expect(state.profiles[1].name).toBe('Renamed on collision');
    expect(state.activeProfileId).toBe(ID1);
  });

  it('returns clear errors for bad files and does not write', async () => {
    const badJson = await useProfileStore.getState().importProfiles('{nope');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.error).toContain('Invalid JSON');
    }

    const wrongVersion = await useProfileStore
      .getState()
      .importProfiles(JSON.stringify({ format: 'open2c-profiles', version: 2, profiles: [] }));
    expect(wrongVersion.ok).toBe(false);
    expect(storage.insertProfiles).not.toHaveBeenCalled();
  });

  it('returns a save error when the insert fails', async () => {
    vi.mocked(storage.insertProfiles).mockRejectedValue(new Error('full'));

    const outcome = await useProfileStore.getState().importProfiles(importJson);

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toContain('Could not save');
    }
    expect(useProfileStore.getState().profiles).toEqual([]);
  });
});
