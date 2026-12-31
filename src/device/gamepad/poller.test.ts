import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptySnapshot } from '../../domain/input';
import { readGamepadIdentity } from '../drivers/registry';
import {
  getLatestGamepadIdentity,
  mapGamepad,
  pickGamepad,
  sampleGamepad,
  startGamepadMonitor,
} from './poller';

interface FakeButton {
  pressed?: boolean;
  value?: number;
}

function makeGamepad(options: {
  id?: string;
  connected?: boolean;
  mapping?: string;
  buttons?: Record<number, FakeButton>;
  axes?: number[];
  timestamp?: number;
} = {}): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, index) => {
    const button = options.buttons?.[index];
    return {
      pressed: button?.pressed ?? false,
      touched: button?.pressed ?? false,
      value: button?.value ?? (button?.pressed ? 1 : 0),
    };
  });
  return {
    id: options.id ?? '8BitDo Ultimate 2C (STANDARD GAMEPAD)',
    index: 0,
    connected: options.connected ?? true,
    mapping: options.mapping ?? 'standard',
    timestamp: options.timestamp ?? 0,
    axes: options.axes ?? [0, 0, 0, 0],
    buttons,
    hapticActuators: [],
    vibrationActuator: null,
  } as unknown as Gamepad;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mapGamepad', () => {
  it('maps buttons, D-pad, sticks, and triggers to the normalized snapshot', () => {
    const pad = makeGamepad({
      buttons: {
        0: { pressed: true },
        6: { pressed: true, value: 0.6 },
        7: { pressed: false, value: 0.25 },
        12: { pressed: true },
        14: { pressed: true },
      },
      axes: [0.5, -0.5, 1.5, -2],
      timestamp: 1234.5,
    });

    const snapshot = mapGamepad(pad, 42);

    expect(snapshot.connected).toBe(true);
    expect(snapshot.sampledAt).toBe(42);
    expect(snapshot.deviceTimestamp).toBe(1234.5);
    expect(snapshot.id).toContain('8BitDo Ultimate 2C');
    expect(snapshot.buttons.a).toBe(true);
    expect(snapshot.buttons.up).toBe(true);
    expect(snapshot.buttons.left).toBe(true);
    expect(snapshot.buttons.b).toBe(false);
    expect(snapshot.buttons.right).toBe(false);
    expect(snapshot.leftStick).toEqual({ x: 0.5, y: -0.5 });
    expect(snapshot.rightStick).toEqual({ x: 1, y: -1 });
    expect(snapshot.leftTrigger).toBeCloseTo(0.6);
    expect(snapshot.rightTrigger).toBeCloseTo(0.25);
  });

  it('handles a gamepad with missing axes and buttons', () => {
    const bare = {
      id: '',
      connected: true,
      mapping: 'standard',
      axes: [],
      buttons: [],
    } as unknown as Gamepad;

    const snapshot = mapGamepad(bare);

    expect(snapshot.leftStick).toEqual({ x: 0, y: 0 });
    expect(snapshot.leftTrigger).toBe(0);
    expect(snapshot.buttons.a).toBe(false);
  });
});

describe('pickGamepad', () => {
  it('prefers the first connected standard-mapping gamepad', () => {
    const nonStandard = makeGamepad({ id: 'other', mapping: '' });
    const standard = makeGamepad({ id: 'standard' });
    const disconnected = makeGamepad({ id: 'off', connected: false });

    expect(pickGamepad([null, disconnected, nonStandard, standard])).toBe(standard);
    expect(pickGamepad([null, nonStandard])).toBe(nonStandard);
    expect(pickGamepad([disconnected])).toBeNull();
    expect(pickGamepad(null)).toBeNull();
  });
});

describe('sampleGamepad', () => {
  it('returns the empty snapshot when no gamepad is available', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => [null],
    });

    expect(sampleGamepad()).toEqual(createEmptySnapshot());
  });

  it('returns live input from the connected gamepad', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => [makeGamepad({ buttons: { 1: { pressed: true } } })],
    });

    const snapshot = sampleGamepad();

    expect(snapshot.connected).toBe(true);
    expect(snapshot.buttons.b).toBe(true);
    expect(snapshot.sampledAt).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(snapshot.sampledAt)).toBe(true);
    expect(snapshot.deviceTimestamp).toBe(0);
  });

  it('keeps the device timestamp from the raw gamepad sample', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => [makeGamepad({ timestamp: 987 })],
    });

    expect(sampleGamepad().deviceTimestamp).toBe(987);
  });

  it('returns the empty snapshot when the Gamepad API is missing', () => {
    vi.stubGlobal('navigator', {});
    expect(sampleGamepad()).toEqual(createEmptySnapshot());
  });

  it('keeps read-only metadata for the last sampled gamepad', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => [
        makeGamepad({
          id: 'Generic USB Gamepad (Vendor: 1234 Product: 5678)',
          mapping: '',
          axes: [0, 0, 0, 0, 0, 0],
          timestamp: 55,
        }),
      ],
    });

    sampleGamepad();

    expect(getLatestGamepadIdentity()).toEqual({
      id: 'Generic USB Gamepad (Vendor: 1234 Product: 5678)',
      mapping: '',
      buttonsLength: 17,
      axesLength: 6,
      connected: true,
      timestamp: 55,
    });
    expect(readGamepadIdentity(null)).toBeNull();
  });
});

describe('startGamepadMonitor', () => {
  it('samples once per animation frame and stops on request', () => {
    vi.stubGlobal('navigator', {
      getGamepads: () => [makeGamepad({ buttons: { 0: { pressed: true } } })],
    });
    const frames: FrameRequestCallback[] = [];
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    const cancelFrame = vi.fn();
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);

    const samples: boolean[] = [];
    const stop = startGamepadMonitor((snapshot) => samples.push(snapshot.buttons.a));
    expect(requestFrame).toHaveBeenCalledTimes(1);

    frames.shift()?.(0);
    expect(samples).toEqual([true]);
    expect(requestFrame).toHaveBeenCalledTimes(2);

    stop();
    expect(cancelFrame).toHaveBeenCalled();

    frames.shift()?.(1);
    expect(samples).toEqual([true]);
  });
});
