import { describe, expect, it } from 'vitest';
import {
  containerLabel,
  evaluateFlasherDeviceGate,
  evaluateStage3Gate,
  trustBadgeLabel,
} from './firmwareFlasherStore';

describe('flasher device gate', () => {
  it('requires exactly one active connected bootloader device', () => {
    expect(
      evaluateFlasherDeviceGate({
        activeIsBootloader: false,
        bootloaderCount: 0,
        connectionStatus: 'idle',
      }).ready,
    ).toBe(false);
    expect(
      evaluateFlasherDeviceGate({
        activeIsBootloader: true,
        bootloaderCount: 2,
        connectionStatus: 'connected',
      }).reason,
    ).toContain('Disconnect extras');
    expect(
      evaluateFlasherDeviceGate({
        activeIsBootloader: true,
        bootloaderCount: 1,
        connectionStatus: 'disconnected',
      }).ready,
    ).toBe(false);
    expect(
      evaluateFlasherDeviceGate({
        activeIsBootloader: false,
        bootloaderCount: 1,
        connectionStatus: 'connected',
      }).ready,
    ).toBe(false);
    expect(
      evaluateFlasherDeviceGate({
        activeIsBootloader: true,
        bootloaderCount: 1,
        connectionStatus: 'connected',
      }),
    ).toEqual({ ready: true, reason: null });
  });
});

describe('Stage 3 gate', () => {
  const complete = {
    deviceReady: true,
    flasherVerified: true,
    stage1Verified: true,
    stage2Valid: true,
    confirmPhrase: 'FLASH',
    confirmWarning: true,
  };

  it('passes only when every requirement is met', () => {
    expect(evaluateStage3Gate(complete)).toEqual({ ready: true, reasons: [] });
  });

  it('lists every missing requirement and stays hard-blocked while the flasher flag is false', () => {
    const result = evaluateStage3Gate({
      ...complete,
      flasherVerified: false,
      stage1Verified: false,
      confirmPhrase: 'flash',
      confirmWarning: false,
    });
    expect(result.ready).toBe(false);
    expect(result.reasons.join(' ')).toContain('G3');
    expect(result.reasons.join(' ')).toContain('Stage 1');
    expect(result.reasons.join(' ')).toContain('FLASH');
    expect(result.reasons.join(' ')).toContain('warning box');
  });
});

describe('flasher display helpers', () => {
  it('labels containers and trust badges', () => {
    expect(containerLabel('bin-full')).toContain('0x13000');
    expect(containerLabel('bin-app')).toContain('0x12400');
    expect(containerLabel('dat')).toContain('0x1241C');
    expect(trustBadgeLabel(null)).toBe('Blocked');
    expect(
      trustBadgeLabel({
        status: 'user-pin',
        label: 'User-pinned image (not on the allowlist)',
      }),
    ).toContain('User-pinned');
    expect(
      trustBadgeLabel({ status: 'allowlist', label: 'Verified allowlist: stock' }),
    ).toContain('Verified allowlist');
  });
});
