import { describe, expect, it } from 'vitest';
import { createEmptySnapshot, type InputSnapshot, type ButtonId } from './input';
import {
  expandMacroSteps,
  framesToMs,
  type MacroProfile,
  type MacroStep,
} from './macros';
import {
  isStepActiveAt,
  scoreMacroAttempt,
  TRAINER_TOLERANCE_MS,
  trainerGradeForScore,
  type TrainerSample,
} from './macroTrainer';

function makeProfile(steps: MacroStep[], overrides: Partial<MacroProfile> = {}): MacroProfile {
  const timestamp = '2026-12-31T10:00:00.000Z';
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    name: 'Trainer macro',
    durationFrames: 120,
    loopMode: 'once',
    loopCount: 1,
    steps,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

function snapshot(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  const base = createEmptySnapshot();
  return {
    ...base,
    connected: true,
    buttons: { ...base.buttons, ...(overrides.buttons ?? {}) },
    ...overrides,
    ...(overrides.buttons ? { buttons: { ...base.buttons, ...overrides.buttons } } : {}),
  };
}

function pressed(button: ButtonId): Partial<InputSnapshot> {
  return { buttons: { ...createEmptySnapshot().buttons, [button]: true } };
}

function sample(timeMs: number, overrides: Partial<InputSnapshot> = {}): TrainerSample {
  return { timeMs, snapshot: snapshot(overrides) };
}

describe('isStepActiveAt', () => {
  it('checks button presses', () => {
    const step: MacroStep = { kind: 'button', button: 'a', startFrame: 0, durationFrames: 10 };
    expect(isStepActiveAt(step, snapshot())).toBe(false);
    expect(isStepActiveAt(step, snapshot(pressed('a')))).toBe(true);
    expect(isStepActiveAt(step, snapshot(pressed('b')))).toBe(false);
  });

  it('checks 8-way stick sectors at radius 0.5 or more', () => {
    const right: MacroStep = {
      kind: 'stick',
      stick: 'left',
      direction: 'right',
      startFrame: 0,
      durationFrames: 10,
    };
    expect(isStepActiveAt(right, snapshot({ leftStick: { x: 0.4, y: 0 } }))).toBe(false);
    expect(isStepActiveAt(right, snapshot({ leftStick: { x: 0.5, y: 0 } }))).toBe(true);
    expect(isStepActiveAt(right, snapshot({ leftStick: { x: 0.6, y: 0 } }))).toBe(true);
    expect(isStepActiveAt(right, snapshot({ leftStick: { x: 0.6, y: 0.6 } }))).toBe(false);

    const upRight: MacroStep = {
      kind: 'stick',
      stick: 'right',
      direction: 'up-right',
      startFrame: 0,
      durationFrames: 10,
    };
    expect(isStepActiveAt(upRight, snapshot({ rightStick: { x: 0.6, y: -0.6 } }))).toBe(true);
    expect(isStepActiveAt(upRight, snapshot({ rightStick: { x: 0.6, y: 0.6 } }))).toBe(false);
    expect(isStepActiveAt(upRight, snapshot({ rightStick: { x: 0.3, y: -0.3 } }))).toBe(false);

    const up: MacroStep = {
      kind: 'stick',
      stick: 'left',
      direction: 'up',
      startFrame: 0,
      durationFrames: 10,
    };
    expect(isStepActiveAt(up, snapshot({ leftStick: { x: 0, y: -0.8 } }))).toBe(true);
    expect(isStepActiveAt(up, snapshot({ leftStick: { x: 0, y: 0.8 } }))).toBe(false);
  });

  it('checks trigger thresholds with max(0.05, value - 0.15)', () => {
    const partial: MacroStep = {
      kind: 'trigger',
      trigger: 'right',
      value: 0.8,
      startFrame: 0,
      durationFrames: 10,
    };
    expect(isStepActiveAt(partial, snapshot({ rightTrigger: 0.64 }))).toBe(false);
    expect(isStepActiveAt(partial, snapshot({ rightTrigger: 0.65 }))).toBe(true);
    expect(isStepActiveAt(partial, snapshot({ leftTrigger: 1 }))).toBe(false);

    const low: MacroStep = {
      kind: 'trigger',
      trigger: 'left',
      value: 0,
      startFrame: 0,
      durationFrames: 10,
    };
    expect(isStepActiveAt(low, snapshot({ leftTrigger: 0.04 }))).toBe(false);
    expect(isStepActiveAt(low, snapshot({ leftTrigger: 0.05 }))).toBe(true);
  });

  it('handles non-finite inputs safely', () => {
    const step: MacroStep = {
      kind: 'stick',
      stick: 'left',
      direction: 'up',
      startFrame: 0,
      durationFrames: 10,
    };
    expect(
      isStepActiveAt(step, snapshot({ leftStick: { x: Number.NaN, y: Number.NaN } })),
    ).toBe(false);
    const trigger: MacroStep = {
      kind: 'trigger',
      trigger: 'left',
      value: 1,
      startFrame: 0,
      durationFrames: 10,
    };
    expect(isStepActiveAt(trigger, snapshot({ leftTrigger: Number.NaN }))).toBe(false);
  });
});

describe('scoreMacroAttempt', () => {
  it('scores a perfect button hold at 100 and grade S', () => {
    const profile = makeProfile([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(profile, [
      sample(0, pressed('a')),
      sample(250, pressed('a')),
      sample(500),
    ]);

    expect(result.score).toBe(100);
    expect(result.grade).toBe('S');
    expect(result.accuracyPercent).toBe(100);
    expect(result.avgStartErrorMs).toBe(0);
    expect(result.matchedSteps).toBe(1);
    expect(result.totalSteps).toBe(1);
    expect(result.steps[0]).toMatchObject({
      matched: true,
      actualStartMs: 0,
      actualEndMs: 500,
      startDeltaMs: 0,
      holdDeltaMs: 0,
      score: 100,
    });
  });

  it('penalizes a late start and a short hold by the spec formula', () => {
    const profile = makeProfile([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(profile, [
      sample(50, pressed('a')),
      sample(550),
    ]);
    // Start error 50ms => 70 * 0.5 = 35 penalty. Hold exact => 0. Score 65.
    expect(result.steps[0].startDeltaMs).toBe(50);
    expect(result.steps[0].holdDeltaMs).toBe(0);
    expect(result.steps[0].score).toBe(65);
    expect(result.score).toBe(65);
    expect(result.grade).toBe('C');
    expect(result.avgStartErrorMs).toBe(50);

    const earlyRelease = scoreMacroAttempt(profile, [
      sample(0, pressed('a')),
      sample(250),
    ]);
    // Hold 250ms vs 500ms => 30 * 0.5 = 15 penalty. Score 85.
    expect(earlyRelease.steps[0].holdDeltaMs).toBe(-250);
    expect(earlyRelease.steps[0].score).toBe(85);
    expect(earlyRelease.grade).toBe('A');
  });

  it('counts a rising edge outside the tolerance window as missed', () => {
    const profile = makeProfile([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(profile, [
      sample(TRAINER_TOLERANCE_MS + 1, pressed('a')),
      sample(600),
    ]);

    expect(result.steps[0]).toMatchObject({
      matched: false,
      score: 0,
      startDeltaMs: null,
      holdDeltaMs: null,
      actualStartMs: null,
      actualEndMs: null,
    });
    expect(result.matchedSteps).toBe(0);
    expect(result.score).toBe(0);
    expect(result.accuracyPercent).toBe(0);
    expect(result.avgStartErrorMs).toBeNull();
    expect(result.grade).toBe('D');
  });

  it('accepts an edge exactly on the tolerance boundary', () => {
    const profile = makeProfile([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(profile, [
      sample(TRAINER_TOLERANCE_MS, pressed('a')),
      sample(600),
    ]);
    expect(result.steps[0].matched).toBe(true);
    expect(result.steps[0].startDeltaMs).toBe(100);
    // Start penalty 70, hold exact => score 30.
    expect(result.steps[0].score).toBe(30);
  });

  it('scores fallback run end when a step is still held', () => {
    const profile = makeProfile([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(
      profile,
      [sample(0, pressed('a')), sample(500, pressed('a'))],
      { runEndMs: 500 },
    );
    expect(result.steps[0].actualEndMs).toBe(500);
    expect(result.steps[0].score).toBe(100);
  });

  it('scores overlapping combo targets independently and sorts unsorted samples', () => {
    const profile = makeProfile([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 30 },
      { kind: 'button', button: 'b', startFrame: 0, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(profile, [
      sample(500, pressed('a')),
      sample(0, { buttons: { ...createEmptySnapshot().buttons, a: true, b: true } }),
    ]);

    expect(result.totalSteps).toBe(2);
    expect(result.matchedSteps).toBe(2);
    expect(result.steps.every((step) => step.score === 100)).toBe(true);
  });

  it('expands ping-pong passes and mirrors reverse steps', () => {
    const profile = makeProfile(
      [{ kind: 'button', button: 'b', startFrame: 10, durationFrames: 10 }],
      { durationFrames: 60, loopMode: 'ping-pong', loopCount: 2 },
    );
    const expanded = expandMacroSteps(profile);
    expect(expanded.map((item) => item.startFrame)).toEqual([10, 40]);
    expect(expanded[1].startMs).toBeCloseTo(1000 + framesToMs(40), 5);

    const firstStart = framesToMs(10);
    const firstEnd = framesToMs(20);
    const secondStart = 1000 + framesToMs(40);
    const secondEnd = 1000 + framesToMs(50);
    const result = scoreMacroAttempt(profile, [
      sample(firstStart, pressed('b')),
      sample(firstEnd),
      sample(secondStart, pressed('b')),
      sample(secondEnd),
    ]);

    expect(result.totalSteps).toBe(2);
    expect(result.matchedSteps).toBe(2);
    expect(result.steps.map((step) => step.pass)).toEqual([0, 1]);
    expect(result.steps[1].expectedStartMs).toBeCloseTo(secondStart, 5);
    expect(result.score).toBeGreaterThanOrEqual(99);
  });

  it('scores a stick and trigger timeline', () => {
    const profile = makeProfile([
      { kind: 'stick', stick: 'left', direction: 'up', startFrame: 0, durationFrames: 30 },
      { kind: 'trigger', trigger: 'right', value: 1, startFrame: 30, durationFrames: 30 },
    ]);
    const result = scoreMacroAttempt(profile, [
      sample(0, { leftStick: { x: 0, y: -0.9 } }),
      sample(500, { rightTrigger: 0.9 }),
      sample(1000),
    ]);

    expect(result.totalSteps).toBe(2);
    expect(result.matchedSteps).toBe(2);
    expect(result.steps.every((step) => step.score === 100)).toBe(true);
  });

  it('returns an empty result for a macro with no steps', () => {
    const result = scoreMacroAttempt(makeProfile([]), []);
    expect(result).toMatchObject({
      score: 0,
      grade: 'D',
      accuracyPercent: 0,
      avgStartErrorMs: null,
      matchedSteps: 0,
      totalSteps: 0,
      steps: [],
    });
  });
});

describe('trainerGradeForScore', () => {
  it('uses the S/A/B/C/D boundaries', () => {
    expect(trainerGradeForScore(100)).toBe('S');
    expect(trainerGradeForScore(95)).toBe('S');
    expect(trainerGradeForScore(94)).toBe('A');
    expect(trainerGradeForScore(85)).toBe('A');
    expect(trainerGradeForScore(84)).toBe('B');
    expect(trainerGradeForScore(70)).toBe('B');
    expect(trainerGradeForScore(69)).toBe('C');
    expect(trainerGradeForScore(50)).toBe('C');
    expect(trainerGradeForScore(49)).toBe('D');
    expect(trainerGradeForScore(0)).toBe('D');
  });
});
