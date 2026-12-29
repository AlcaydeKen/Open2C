/** Normalized input model shared by the gamepad poller, stores, and UI. */

export type ButtonId =
  | 'a'
  | 'b'
  | 'x'
  | 'y'
  | 'lb'
  | 'rb'
  | 'view'
  | 'start'
  | 'l3'
  | 'r3'
  | 'guide'
  | 'up'
  | 'down'
  | 'left'
  | 'right';

export const BUTTON_IDS: readonly ButtonId[] = [
  'a',
  'b',
  'x',
  'y',
  'lb',
  'rb',
  'view',
  'start',
  'l3',
  'r3',
  'guide',
  'up',
  'down',
  'left',
  'right',
];

export const BUTTON_LABELS: Record<ButtonId, string> = {
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  lb: 'LB',
  rb: 'RB',
  view: 'View',
  start: 'Start',
  l3: 'L3',
  r3: 'R3',
  guide: 'Guide',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
};

export interface StickPosition {
  x: number;
  y: number;
}

/** Trigger value in the range 0 to 1. */
export type TriggerValue = number;

export type ButtonState = Record<ButtonId, boolean>;

export interface InputSnapshot {
  connected: boolean;
  id: string;
  buttons: ButtonState;
  leftStick: StickPosition;
  rightStick: StickPosition;
  leftTrigger: TriggerValue;
  rightTrigger: TriggerValue;
  /** Browser time of this sample in milliseconds, or 0 for an empty snapshot. */
  sampledAt: number;
  /** Raw Gamepad.timestamp from the browser, or 0 when no gamepad is present. */
  deviceTimestamp: number;
}

export function createEmptyButtons(): ButtonState {
  return Object.fromEntries(BUTTON_IDS.map((id) => [id, false])) as ButtonState;
}

export function createEmptySnapshot(): InputSnapshot {
  return {
    connected: false,
    id: '',
    buttons: createEmptyButtons(),
    leftStick: { x: 0, y: 0 },
    rightStick: { x: 0, y: 0 },
    leftTrigger: 0,
    rightTrigger: 0,
    sampledAt: 0,
    deviceTimestamp: 0,
  };
}
