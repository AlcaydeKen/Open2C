import {
  createEmptyButtons,
  createEmptySnapshot,
  type ButtonId,
  type InputSnapshot,
} from '../../domain/input';
import { readGamepadIdentity } from '../drivers/registry';
import type { GamepadIdentity } from '../drivers/types';

let latestGamepadIdentity: GamepadIdentity | null = null;

/** Metadata of the last sampled gamepad, for driver detection UI. No device access. */
export function getLatestGamepadIdentity(): GamepadIdentity | null {
  return latestGamepadIdentity;
}

export function isGamepadApiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
}

/** Standard-mapping button indices. See W3C Gamepad API "standard" mapping. */
const BUTTON_INDEX: Record<ButtonId, number> = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  view: 8,
  start: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  guide: 16,
};

const LEFT_TRIGGER_BUTTON_INDEX = 6;
const RIGHT_TRIGGER_BUTTON_INDEX = 7;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(max, Math.max(min, value));
}

function readButton(gamepad: Gamepad, index: number) {
  return gamepad.buttons?.[index];
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Maps a raw Gamepad object to the normalized input model. */
export function mapGamepad(gamepad: Gamepad, sampledAt = 0): InputSnapshot {
  const buttons = createEmptyButtons();
  for (const [id, index] of Object.entries(BUTTON_INDEX) as Array<[ButtonId, number]>) {
    buttons[id] = Boolean(readButton(gamepad, index)?.pressed);
  }

  const axes = gamepad.axes ?? [];
  return {
    connected: Boolean(gamepad.connected),
    id: gamepad.id ?? '',
    buttons,
    leftStick: {
      x: clamp(axes[0] ?? 0, -1, 1),
      y: clamp(axes[1] ?? 0, -1, 1),
    },
    rightStick: {
      x: clamp(axes[2] ?? 0, -1, 1),
      y: clamp(axes[3] ?? 0, -1, 1),
    },
    leftTrigger: clamp(readButton(gamepad, LEFT_TRIGGER_BUTTON_INDEX)?.value ?? 0, 0, 1),
    rightTrigger: clamp(readButton(gamepad, RIGHT_TRIGGER_BUTTON_INDEX)?.value ?? 0, 0, 1),
    sampledAt,
    deviceTimestamp: Number.isFinite(gamepad.timestamp) ? gamepad.timestamp : 0,
  };
}

/** Picks the first connected standard-mapping gamepad, else the first connected one. */
export function pickGamepad(pads: ArrayLike<Gamepad | null | undefined> | null): Gamepad | null {
  if (!pads) {
    return null;
  }
  const connected: Gamepad[] = [];
  for (let index = 0; index < pads.length; index += 1) {
    const pad = pads[index];
    if (pad && pad.connected) {
      connected.push(pad);
    }
  }
  return connected.find((pad) => pad.mapping === 'standard') ?? connected[0] ?? null;
}

/** Reads the current controller state once. Never sends reports to the device. */
export function sampleGamepad(): InputSnapshot {
  if (!isGamepadApiSupported()) {
    return createEmptySnapshot();
  }
  const pad = pickGamepad(navigator.getGamepads());
  latestGamepadIdentity = readGamepadIdentity(pad);
  return pad ? mapGamepad(pad, nowMs()) : createEmptySnapshot();
}

/** Polls the Gamepad API once per animation frame. Returns a stop function. */
export function startGamepadMonitor(onSample: (snapshot: InputSnapshot) => void): () => void {
  if (!isGamepadApiSupported() || typeof requestAnimationFrame !== 'function') {
    return () => {};
  }

  let stopped = false;
  let frame = 0;

  const tick = () => {
    if (stopped) {
      return;
    }
    onSample(sampleGamepad());
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(frame);
    }
  };
}
