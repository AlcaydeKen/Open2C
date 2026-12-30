import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptySnapshot, type InputSnapshot } from '../domain/input';
import { createInitialInputState, useInputStore } from './inputStore';
import { createInitialLogState, useLogStore } from './logStore';

function makeSnapshot(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    ...createEmptySnapshot(),
    connected: true,
    leftStick: { x: 0.25, y: -0.5 },
    rightStick: { x: 0.75, y: 0.5 },
    leftTrigger: 0.1,
    rightTrigger: 0.9,
    sampledAt: 1234,
    deviceTimestamp: 99,
    ...overrides,
  };
}

beforeEach(() => {
  useInputStore.setState(createInitialInputState());
  useLogStore.getState().setEnabled(false);
  useLogStore.setState(createInitialLogState());
});

afterEach(() => {
  useLogStore.getState().setEnabled(false);
  vi.restoreAllMocks();
});

describe('logStore', () => {
  it('is off by default and records nothing while off', () => {
    expect(useLogStore.getState().enabled).toBe(false);

    useInputStore.getState().setSnapshot(makeSnapshot());
    useLogStore.getState().recordHidReport('out', 0x81, Uint8Array.from([1, 2]));
    useLogStore.getState().recordGamepadSnapshot(makeSnapshot());

    expect(useLogStore.getState().entries).toHaveLength(0);
  });

  it('records gamepad entries only when input changes while enabled', () => {
    useLogStore.getState().setEnabled(true);
    expect(useLogStore.getState().enabled).toBe(true);

    useInputStore.getState().setSnapshot(makeSnapshot());
    expect(useLogStore.getState().entries).toHaveLength(1);
    expect(useLogStore.getState().entries[0]).toMatchObject({
      source: 'gamepad',
      direction: 'in',
      leftTrigger: 0.1,
      sampledAt: 1234,
    });

    useInputStore
      .getState()
      .setSnapshot(makeSnapshot({ sampledAt: 5678, deviceTimestamp: 150 }));
    expect(useLogStore.getState().entries).toHaveLength(1);

    useInputStore
      .getState()
      .setSnapshot(
        makeSnapshot({
          buttons: { ...createEmptySnapshot().buttons, a: true },
          sampledAt: 6000,
        }),
      );
    expect(useLogStore.getState().entries).toHaveLength(2);
    expect(useLogStore.getState().entries[1].seq).toBe(2);

    useInputStore.getState().setSnapshot(createEmptySnapshot());
    useInputStore.getState().setSnapshot(makeSnapshot());
    expect(useLogStore.getState().entries).toHaveLength(3);
  });

  it('records HID entries only while enabled', () => {
    useLogStore.getState().recordHidReport('out', 0x81, Uint8Array.from([0x05, 0xc1]));
    expect(useLogStore.getState().entries).toHaveLength(0);

    useLogStore.getState().setEnabled(true);
    useLogStore.getState().recordHidReport('out', 0x81, Uint8Array.from([0x05, 0xc1]));
    useLogStore.getState().recordHidReport('in', 0x02, Uint8Array.from([0x22]));

    const entries = useLogStore.getState().entries;
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ source: 'hid', direction: 'out', reportId: 0x81 });
    expect(entries[1]).toMatchObject({ source: 'hid', direction: 'in', reportId: 0x02 });
    expect(entries[0].seq).toBe(1);
    expect(entries[1].seq).toBe(2);
  });

  it('clears entries and resets dropped on Clear', () => {
    useLogStore.getState().setEnabled(true);
    useLogStore.getState().recordHidReport('in', 0x02, Uint8Array.from([1]));
    useLogStore.setState({ dropped: 4 });

    useLogStore.getState().clear();

    const state = useLogStore.getState();
    expect(state.entries).toEqual([]);
    expect(state.dropped).toBe(0);
    expect(state.nextSeq).toBe(1);
    useLogStore.getState().recordHidReport('in', 0x02, Uint8Array.from([1]));
    expect(useLogStore.getState().entries[0].seq).toBe(1);
  });

  it('clears the buffer and stops recording when disabled', () => {
    useLogStore.getState().setEnabled(true);
    useLogStore.getState().recordHidReport('in', 0x02, Uint8Array.from([1]));
    expect(useLogStore.getState().entries).toHaveLength(1);

    useLogStore.getState().setEnabled(false);

    expect(useLogStore.getState().entries).toEqual([]);
    expect(useLogStore.getState().dropped).toBe(0);
    expect(useLogStore.getState().enabled).toBe(false);
    useLogStore.getState().recordHidReport('in', 0x02, Uint8Array.from([1]));
    useInputStore.getState().setSnapshot(makeSnapshot());
    expect(useLogStore.getState().entries).toHaveLength(0);
  });

  it('never writes to localStorage or sessionStorage', () => {
    const localSpy = vi.spyOn(Storage.prototype, 'setItem');
    useLogStore.getState().setEnabled(true);
    useInputStore.getState().setSnapshot(makeSnapshot());
    useLogStore.getState().recordHidReport('in', 0x02, Uint8Array.from([1]));

    expect(localSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
