import { describe, expect, it } from 'vitest';
import {
  compileMacroPayload,
  createEmptyMacroProfile,
  expandMacroSteps,
  FRAME_MS,
  framesToMs,
  macroPassCount,
  MACRO_FPS,
  MacroProfileSchema,
  msToFrames,
  type MacroProfile,
} from './macros';

function makeProfile(overrides: Partial<MacroProfile> = {}): MacroProfile {
  const timestamp = '2026-12-31T10:00:00.000Z';
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    name: 'Test macro',
    durationFrames: 120,
    loopMode: 'once',
    loopCount: 1,
    steps: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

describe('macro frame helpers', () => {
  it('converts frames and milliseconds at 60 fps and snaps ms edits', () => {
    expect(MACRO_FPS).toBe(60);
    expect(FRAME_MS).toBeCloseTo(16.6666667, 5);
    expect(framesToMs(60)).toBe(1000);
    expect(framesToMs(1)).toBeCloseTo(16.6666667, 5);
    expect(msToFrames(1000)).toBe(60);
    expect(msToFrames(16.7)).toBe(1);
    expect(msToFrames(8)).toBe(0);
    expect(msToFrames(25)).toBe(2);
    expect(msToFrames(Number.NaN)).toBe(0);
    expect(msToFrames(-100)).toBe(0);
    expect(framesToMs(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('MacroProfileSchema', () => {
  it('accepts a valid profile and applies the trigger default value', () => {
    const parsed = MacroProfileSchema.parse({
      ...makeProfile(),
      steps: [
        { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
        { kind: 'stick', stick: 'left', direction: 'up-right', startFrame: 0, durationFrames: 30 },
        { kind: 'trigger', trigger: 'right', startFrame: 30, durationFrames: 30 },
      ],
    });
    expect(parsed.steps).toHaveLength(3);
    const trigger = parsed.steps[2];
    expect(trigger.kind).toBe('trigger');
    if (trigger.kind === 'trigger') {
      expect(trigger.value).toBe(1);
    }
  });

  it('allows overlapping steps for different targets and adjacent same-target steps', () => {
    const parsed = MacroProfileSchema.safeParse(
      makeProfile({
        steps: [
          { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
          { kind: 'button', button: 'b', startFrame: 0, durationFrames: 30 },
          { kind: 'stick', stick: 'left', direction: 'up', startFrame: 0, durationFrames: 30 },
          { kind: 'trigger', trigger: 'left', value: 0.5, startFrame: 0, durationFrames: 30 },
          { kind: 'button', button: 'a', startFrame: 30, durationFrames: 30 },
        ],
      }),
    );
    expect(parsed.success).toBe(true);
  });

  it('rejects overlapping steps with the same target', () => {
    const overlap = MacroProfileSchema.safeParse(
      makeProfile({
        steps: [
          { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
          { kind: 'button', button: 'a', startFrame: 20, durationFrames: 30 },
        ],
      }),
    );
    expect(overlap.success).toBe(false);

    const stickOverlap = MacroProfileSchema.safeParse(
      makeProfile({
        steps: [
          { kind: 'stick', stick: 'left', direction: 'up', startFrame: 0, durationFrames: 30 },
          { kind: 'stick', stick: 'left', direction: 'down', startFrame: 10, durationFrames: 30 },
        ],
      }),
    );
    expect(stickOverlap.success).toBe(false);

    const triggerOverlap = MacroProfileSchema.safeParse(
      makeProfile({
        steps: [
          { kind: 'trigger', trigger: 'left', value: 1, startFrame: 0, durationFrames: 30 },
          { kind: 'trigger', trigger: 'left', value: 0.2, startFrame: 0, durationFrames: 30 },
        ],
      }),
    );
    expect(triggerOverlap.success).toBe(false);
  });

  it('rejects steps past the duration, limits, bad loop counts, and unknown keys', () => {
    const pastEnd = MacroProfileSchema.safeParse(
      makeProfile({
        durationFrames: 60,
        steps: [{ kind: 'button', button: 'a', startFrame: 40, durationFrames: 30 }],
      }),
    );
    expect(pastEnd.success).toBe(false);

    expect(MacroProfileSchema.safeParse(makeProfile({ durationFrames: 0 })).success).toBe(false);
    expect(MacroProfileSchema.safeParse(makeProfile({ durationFrames: 3601 })).success).toBe(false);
    expect(MacroProfileSchema.safeParse(makeProfile({ durationFrames: 3600 })).success).toBe(true);
    expect(MacroProfileSchema.safeParse(makeProfile({ durationFrames: 1 })).success).toBe(true);

    expect(MacroProfileSchema.safeParse(makeProfile({ loopCount: 0 })).success).toBe(false);
    expect(MacroProfileSchema.safeParse(makeProfile({ loopCount: 100 })).success).toBe(false);
    expect(
      MacroProfileSchema.safeParse(
        makeProfile({ loopMode: 'once', loopCount: 2 }),
      ).success,
    ).toBe(false);
    expect(
      MacroProfileSchema.safeParse(
        makeProfile({ loopMode: 'repeat', loopCount: 2 }),
      ).success,
    ).toBe(true);

    const tooManySteps = Array.from({ length: 129 }, (_, index) => ({
      kind: 'button' as const,
      button: 'a' as const,
      startFrame: index,
      durationFrames: 1,
    }));
    expect(
      MacroProfileSchema.safeParse(
        makeProfile({ durationFrames: 3600, steps: tooManySteps }),
      ).success,
    ).toBe(false);

    expect(MacroProfileSchema.safeParse({ ...makeProfile(), extra: true }).success).toBe(false);
    expect(
      MacroProfileSchema.safeParse({
        ...makeProfile(),
        steps: [
          { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30, extra: true },
        ],
      }).success,
    ).toBe(false);
    expect(
      MacroProfileSchema.safeParse(
        makeProfile({
          steps: [
            { kind: 'trigger', trigger: 'left', value: 1.5, startFrame: 0, durationFrames: 30 },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(MacroProfileSchema.safeParse(makeProfile({ name: '   ' })).success).toBe(false);
    expect(MacroProfileSchema.safeParse(makeProfile({ name: 'a'.repeat(61) })).success).toBe(false);
  });

  it('creates a valid empty macro profile', () => {
    const profile = createEmptyMacroProfile();
    expect(MacroProfileSchema.safeParse(profile).success).toBe(true);
    expect(profile.steps).toEqual([]);
    expect(profile.loopMode).toBe('once');
    expect(profile.loopCount).toBe(1);
  });
});

describe('loop expansion', () => {
  const base = makeProfile({
    durationFrames: 60,
    loopMode: 'ping-pong',
    loopCount: 3,
    steps: [{ kind: 'button', button: 'a', startFrame: 10, durationFrames: 10 }],
  });

  it('expands once, repeat, and ping-pong passes with mirrored reverse steps', () => {
    expect(macroPassCount(makeProfile({ loopMode: 'once', loopCount: 1 }))).toBe(1);
    expect(macroPassCount(makeProfile({ loopMode: 'repeat', loopCount: 4 }))).toBe(4);
    expect(macroPassCount(base)).toBe(3);

    const expanded = expandMacroSteps(base);
    expect(expanded).toHaveLength(3);
    expect(expanded.map((item) => item.pass)).toEqual([0, 1, 2]);
    expect(expanded.map((item) => item.startFrame)).toEqual([10, 40, 10]);
    expect(expanded[0].startMs).toBeCloseTo(framesToMs(10), 5);
    expect(expanded[1].startMs).toBeCloseTo(1000 + framesToMs(40), 5);
    expect(expanded[1].endMs).toBeCloseTo(1000 + framesToMs(50), 5);
    expect(expanded[2].startMs).toBeCloseTo(2000 + framesToMs(10), 5);
    expect(expanded[1].durationFrames).toBe(10);
  });

  it('repeats forward passes for repeat mode', () => {
    const repeat = makeProfile({
      durationFrames: 60,
      loopMode: 'repeat',
      loopCount: 2,
      steps: [{ kind: 'button', button: 'a', startFrame: 10, durationFrames: 10 }],
    });
    const expanded = expandMacroSteps(repeat);
    expect(expanded.map((item) => item.startFrame)).toEqual([10, 10]);
    expect(expanded.map((item) => item.startMs)).toEqual([
      framesToMs(10),
      1000 + framesToMs(10),
    ]);
  });
});

describe('compileMacroPayload', () => {
  it('builds a deterministic strict read-only payload', () => {
    const profile = makeProfile({
      loopMode: 'repeat',
      loopCount: 2,
      steps: [
        { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
        { kind: 'trigger', trigger: 'left', startFrame: 30, durationFrames: 30 },
      ] as unknown as MacroProfile['steps'],
    });

    const first = compileMacroPayload(profile);
    const second = compileMacroPayload(profile);

    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first).toMatchObject({
      format: 'open2c-macro',
      version: 1,
      fps: 60,
      durationFrames: 120,
      durationMs: 2000,
      loopMode: 'repeat',
      loopCount: 2,
    });
    expect(first.steps).toEqual([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
      { kind: 'trigger', trigger: 'left', value: 1, startFrame: 30, durationFrames: 30 },
    ]);
    expect(Object.keys(first)).toEqual([
      'format',
      'version',
      'fps',
      'durationFrames',
      'durationMs',
      'loopMode',
      'loopCount',
      'steps',
    ]);
  });

  it('rejects an invalid profile and does not mutate the input steps', () => {
    expect(() =>
      compileMacroPayload(makeProfile({ durationFrames: 0 })),
    ).toThrow();

    const profile = makeProfile({
      steps: [
        { kind: 'trigger', trigger: 'right', startFrame: 0, durationFrames: 30 },
      ] as unknown as MacroProfile['steps'],
    });
    const payload = compileMacroPayload(profile);
    expect(profile.steps[0]).toEqual({
      kind: 'trigger',
      trigger: 'right',
      startFrame: 0,
      durationFrames: 30,
    });
    expect(payload.steps[0]).toMatchObject({ value: 1 });
  });
});
