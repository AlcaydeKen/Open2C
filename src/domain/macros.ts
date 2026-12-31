import { z } from 'zod';
import { BUTTON_IDS, BUTTON_LABELS, type ButtonId } from './input';

export const MACRO_FPS = 60;
export const FRAME_MS = 1000 / MACRO_FPS;
export const MACRO_MIN_DURATION_FRAMES = 1;
export const MACRO_MAX_DURATION_FRAMES = 3600;
export const MACRO_MAX_STEPS = 128;
export const MACRO_LOOP_MIN = 1;
export const MACRO_LOOP_MAX = 99;
export const MACRO_NAME_MAX = 60;
export const DEFAULT_MACRO_DURATION_FRAMES = 300;
export const STICK_DIRECTION_LABELS: Record<StickDirection, string> = {
  up: 'Up',
  'up-right': 'Up-right',
  right: 'Right',
  'down-right': 'Down-right',
  down: 'Down',
  'down-left': 'Down-left',
  left: 'Left',
  'up-left': 'Up-left',
};

export const LOOP_MODE_LABELS: Record<LoopMode, string> = {
  once: 'Once',
  repeat: 'Repeat',
  'ping-pong': 'Ping-pong',
};

export const MACRO_PAYLOAD_FORMAT = 'open2c-macro';
export const MACRO_PAYLOAD_VERSION = 1;

export const LOOP_MODES = ['once', 'repeat', 'ping-pong'] as const;
export type LoopMode = (typeof LOOP_MODES)[number];

export const STICK_SIDES = ['left', 'right'] as const;
export type StickSide = (typeof STICK_SIDES)[number];

export const STICK_DIRECTIONS = [
  'up',
  'up-right',
  'right',
  'down-right',
  'down',
  'down-left',
  'left',
  'up-left',
] as const;
export type StickDirection = (typeof STICK_DIRECTIONS)[number];

/** Converts integer frames at 60 fps to milliseconds. */
export function framesToMs(frames: number): number {
  return Number.isFinite(frames) ? (frames * 1000) / MACRO_FPS : 0;
}

/** Snaps a millisecond value to the nearest non-negative frame at 60 fps. */
export function msToFrames(ms: number): number {
  if (!Number.isFinite(ms)) {
    return 0;
  }
  return Math.max(0, Math.round((ms * MACRO_FPS) / 1000));
}

export const ButtonIdSchema = z.enum(BUTTON_IDS as [ButtonId, ...ButtonId[]]);
export const LoopModeSchema = z.enum(LOOP_MODES);
export const StickSideSchema = z.enum(STICK_SIDES);
export const StickDirectionSchema = z.enum(STICK_DIRECTIONS);

const FrameIndexSchema = z
  .number()
  .int()
  .min(0)
  .max(MACRO_MAX_DURATION_FRAMES);
const StepDurationSchema = z
  .number()
  .int()
  .min(1)
  .max(MACRO_MAX_DURATION_FRAMES);

export const MacroButtonStepSchema = z.strictObject({
  kind: z.literal('button'),
  button: ButtonIdSchema,
  startFrame: FrameIndexSchema,
  durationFrames: StepDurationSchema,
});

export const MacroStickStepSchema = z.strictObject({
  kind: z.literal('stick'),
  stick: StickSideSchema,
  direction: StickDirectionSchema,
  startFrame: FrameIndexSchema,
  durationFrames: StepDurationSchema,
});

export const MacroTriggerStepSchema = z.strictObject({
  kind: z.literal('trigger'),
  trigger: StickSideSchema,
  value: z.number().min(0).max(1).default(1),
  startFrame: FrameIndexSchema,
  durationFrames: StepDurationSchema,
});

export const MacroStepSchema = z.discriminatedUnion('kind', [
  MacroButtonStepSchema,
  MacroStickStepSchema,
  MacroTriggerStepSchema,
]);

export type MacroButtonStep = z.infer<typeof MacroButtonStepSchema>;
export type MacroStickStep = z.infer<typeof MacroStickStepSchema>;
export type MacroTriggerStep = z.infer<typeof MacroTriggerStepSchema>;
export type MacroStep = z.infer<typeof MacroStepSchema>;

function targetKeyOf(step: MacroStep): string {
  switch (step.kind) {
    case 'button':
      return `button:${step.button}`;
    case 'stick':
      return `stick:${step.stick}`;
    case 'trigger':
      return `trigger:${step.trigger}`;
  }
}

export function stepTargetKey(step: MacroStep): string {
  return targetKeyOf(step);
}

/** Short human label for a step target and value. */
export function macroStepLabel(step: MacroStep): string {
  switch (step.kind) {
    case 'button':
      return BUTTON_LABELS[step.button];
    case 'stick':
      return `${step.stick === 'left' ? 'Left stick' : 'Right stick'} ${STICK_DIRECTION_LABELS[step.direction]}`;
    case 'trigger':
      return `${step.trigger === 'left' ? 'L2' : 'R2'} ${Math.round(step.value * 100)}%`;
  }
}

export const MacroProfileSchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string().trim().min(1).max(MACRO_NAME_MAX),
    durationFrames: z
      .number()
      .int()
      .min(MACRO_MIN_DURATION_FRAMES)
      .max(MACRO_MAX_DURATION_FRAMES),
    loopMode: LoopModeSchema,
    loopCount: z.number().int().min(MACRO_LOOP_MIN).max(MACRO_LOOP_MAX),
    steps: z.array(MacroStepSchema).max(MACRO_MAX_STEPS),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .superRefine((profile, ctx) => {
    if (profile.loopMode === 'once' && profile.loopCount !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Loop count must be 1 for a one-pass macro.',
        path: ['loopCount'],
      });
    }
    const spans: Array<{ key: string; start: number; end: number; index: number }> = [];
    profile.steps.forEach((step, index) => {
      const end = step.startFrame + step.durationFrames;
      if (end > profile.durationFrames) {
        ctx.addIssue({
          code: 'custom',
          message: 'Step ends after the macro duration.',
          path: ['steps', index],
        });
      }
      const key = targetKeyOf(step);
      for (const previous of spans) {
        if (previous.key === key && previous.start < end && step.startFrame < previous.end) {
          ctx.addIssue({
            code: 'custom',
            message: `Step overlaps another step for ${key}.`,
            path: ['steps', index],
          });
          break;
        }
      }
      spans.push({ key, start: step.startFrame, end, index });
    });
  });

export type MacroProfile = z.infer<typeof MacroProfileSchema>;

/** Creates a new empty app-only macro profile with a valid schema shape. */
export function createEmptyMacroProfile(
  options: { id?: string; name?: string; now?: Date } = {},
): MacroProfile {
  const timestamp = (options.now ?? new Date()).toISOString();
  return {
    id: options.id ?? crypto.randomUUID(),
    name: options.name ?? 'New macro',
    durationFrames: DEFAULT_MACRO_DURATION_FRAMES,
    loopMode: 'once',
    loopCount: 1,
    steps: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** Total passes for preview and trainer. `once` is one pass; other modes use loopCount. */
export function macroPassCount(profile: MacroProfile): number {
  if (profile.loopMode === 'once') {
    return 1;
  }
  return Math.max(MACRO_LOOP_MIN, Math.min(MACRO_LOOP_MAX, Math.trunc(profile.loopCount)));
}

/** Ping-pong pass 0 is forward, pass 1 is reverse, and so on. */
export function macroPassIsReverse(profile: MacroProfile, passIndex: number): boolean {
  return profile.loopMode === 'ping-pong' && passIndex % 2 === 1;
}

export function macroTotalDurationMs(profile: MacroProfile): number {
  return macroPassCount(profile) * framesToMs(profile.durationFrames);
}

export interface ExpandedMacroStep {
  step: MacroStep;
  pass: number;
  /** Frame position inside one pass after ping-pong mirroring. */
  startFrame: number;
  durationFrames: number;
  /** Absolute run time in milliseconds. */
  startMs: number;
  durationMs: number;
  endMs: number;
}

/** Expands a profile into concrete timed steps for every loop pass. */
export function expandMacroSteps(profile: MacroProfile): ExpandedMacroStep[] {
  const passes = macroPassCount(profile);
  const passDurationFrames = profile.durationFrames;
  const passDurationMs = framesToMs(passDurationFrames);
  const expanded: ExpandedMacroStep[] = [];
  for (let pass = 0; pass < passes; pass += 1) {
    const reverse = macroPassIsReverse(profile, pass);
    for (const step of profile.steps) {
      const startFrame = reverse
        ? passDurationFrames - (step.startFrame + step.durationFrames)
        : step.startFrame;
      const durationFrames = step.durationFrames;
      const durationMs = framesToMs(durationFrames);
      const startMs = pass * passDurationMs + framesToMs(startFrame);
      expanded.push({
        step,
        pass,
        startFrame,
        durationFrames,
        startMs,
        durationMs,
        endMs: startMs + durationMs,
      });
    }
  }
  return expanded.sort((left, right) => left.startMs - right.startMs || left.pass - right.pass);
}

function cloneMacroStep(step: MacroStep): MacroStep {
  switch (step.kind) {
    case 'button':
      return {
        kind: 'button',
        button: step.button,
        startFrame: step.startFrame,
        durationFrames: step.durationFrames,
      };
    case 'stick':
      return {
        kind: 'stick',
        stick: step.stick,
        direction: step.direction,
        startFrame: step.startFrame,
        durationFrames: step.durationFrames,
      };
    case 'trigger':
      return {
        kind: 'trigger',
        trigger: step.trigger,
        value: step.value,
        startFrame: step.startFrame,
        durationFrames: step.durationFrames,
      };
  }
}

export interface CompiledMacroPayload {
  format: typeof MACRO_PAYLOAD_FORMAT;
  version: typeof MACRO_PAYLOAD_VERSION;
  fps: typeof MACRO_FPS;
  durationFrames: number;
  durationMs: number;
  loopMode: LoopMode;
  loopCount: number;
  steps: MacroStep[];
}

/** Builds a deterministic read-only payload preview for the future v2 onboard writer. */
export function compileMacroPayload(profile: MacroProfile): CompiledMacroPayload {
  const parsed = MacroProfileSchema.parse(profile);
  return {
    format: MACRO_PAYLOAD_FORMAT,
    version: MACRO_PAYLOAD_VERSION,
    fps: MACRO_FPS,
    durationFrames: parsed.durationFrames,
    durationMs: framesToMs(parsed.durationFrames),
    loopMode: parsed.loopMode,
    loopCount: parsed.loopCount,
    steps: parsed.steps.map(cloneMacroStep),
  };
}
