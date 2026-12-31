import { describe, expect, it } from 'vitest';
import {
  U2C_BOOTLOADER_PRODUCT_ID,
  U2C_BOOTLOADER_USAGE_PAGE,
  U2C_STOCK_FIRMWARE_BYTE,
  U2C_STOCK_FIRMWARE_LABEL,
  U2C_USAGE_PAGE,
  U2C_WARNINGS,
  buildRecoveryState,
  buildUnlockSteps,
  evaluateStockBackupGate,
  evaluateUnlockPreflight,
  type UnlockContext,
} from './8bitdo-u2c-unlock';

const READY_CONTEXT: UnlockContext = {
  vendorId: 0x2dc8,
  productId: 0x310a,
  usagePage: U2C_USAGE_PAGE,
  firmwareByte: U2C_STOCK_FIRMWARE_BYTE,
  firmwareLabel: U2C_STOCK_FIRMWARE_LABEL,
  descriptorSha256: 'a'.repeat(64),
  verifiedDescriptorSha256: 'a'.repeat(64),
  verifiedFirmwareByte: 0x6d,
};

describe('Ultimate 2C unlock preflight and backup gate', () => {
  it('accepts wired 2dc8:310a v1.09 with a verified descriptor and firmware', () => {
    expect(evaluateUnlockPreflight(READY_CONTEXT)).toEqual({ status: 'ready', reasons: [] });
  });

  it('blocks wrong product, wrong usage page, unknown firmware, and unverified descriptor', () => {
    expect(
      evaluateUnlockPreflight({ ...READY_CONTEXT, productId: 0x3208 }).reasons.join(' '),
    ).toContain('2dc8:310a');
    expect(
      evaluateUnlockPreflight({ ...READY_CONTEXT, usagePage: 0xffa0 }).reasons.join(' '),
    ).toContain('0xFF7A');
    expect(
      evaluateUnlockPreflight({ ...READY_CONTEXT, firmwareByte: 0x70, firmwareLabel: 'v1.12' }).reasons.join(' '),
    ).toContain('Unknown firmware');
    expect(
      evaluateUnlockPreflight({ ...READY_CONTEXT, descriptorSha256: 'b'.repeat(64) }).reasons.join(' '),
    ).toContain('descriptor digest');
    expect(
      evaluateUnlockPreflight({ ...READY_CONTEXT, verifiedDescriptorSha256: null }).status,
    ).toBe('blocked');
  });

  it('requires verified bootloader read path (2dc8:3208 at 0x008C) for the stock backup', () => {
    expect(
      evaluateStockBackupGate({
        productId: U2C_BOOTLOADER_PRODUCT_ID,
        usagePage: U2C_BOOTLOADER_USAGE_PAGE,
        bootloaderReadVerified: false,
      }),
    ).toMatchObject({ status: 'blocked' });
    expect(
      evaluateStockBackupGate({
        productId: 0x310a,
        usagePage: 0xff7a,
        bootloaderReadVerified: true,
      }).reasons.join(' '),
    ).toContain('Bootloader mode');
    expect(
      evaluateStockBackupGate({
        productId: U2C_BOOTLOADER_PRODUCT_ID,
        usagePage: U2C_BOOTLOADER_USAGE_PAGE,
        bootloaderReadVerified: true,
      }),
    ).toEqual({ status: 'ready', reasons: [] });
  });

  it('builds blocked workflow steps and keeps post-unlock verification pending', () => {
    const steps = buildUnlockSteps({
      context: READY_CONTEXT,
      bootloader: {
        productId: U2C_BOOTLOADER_PRODUCT_ID,
        usagePage: U2C_BOOTLOADER_USAGE_PAGE,
        bootloaderReadVerified: false,
      },
    });
    expect(steps.map((step) => step.id)).toEqual(['preflight', 'backup', 'guide', 'verify']);
    expect(steps[0].status).toBe('ready');
    expect(steps[1].status).toBe('blocked');
    expect(steps[1].detail).toContain('stock backup is unavailable');
    expect(steps[2].status).toBe('blocked');
    expect(steps[3].status).toBe('pending');
    expect(U2C_WARNINGS.join(' ')).toContain('warranty');
    expect(U2C_WARNINGS.join(' ')).toContain('brick');
    expect(U2C_WARNINGS.join(' ')).toContain('anti-cheat');
  });

  it('builds bootloader recovery guidance and blocks normal writes', () => {
    const blocked = buildRecoveryState({
      detected: 'bootloader',
      backupFilename: 'open2c-backup-u2c.json',
      backupSha256: 'b'.repeat(64),
      bootloaderWriteVerified: false,
      bootloaderReadVerified: false,
    });
    expect(blocked.bootloaderDetected).toBe(true);
    expect(blocked.normalWritesBlocked).toBe(true);
    expect(blocked.restoreAvailable).toBe(false);
    expect(blocked.steps.join(' ')).toContain('2dc8:3208');
    expect(blocked.steps.join(' ')).toContain('open2c-backup-u2c.json');
    expect(blocked.steps.join(' ')).toContain('external recovery');

    const restoreReady = buildRecoveryState({
      detected: 'bootloader',
      backupFilename: 'backup.json',
      backupSha256: null,
      bootloaderWriteVerified: true,
      bootloaderReadVerified: true,
    });
    expect(restoreReady.restoreAvailable).toBe(true);
    expect(restoreReady.steps.join(' ')).toContain('Restore stock firmware');

    const normal = buildRecoveryState({
      detected: 'normal',
      bootloaderWriteVerified: false,
      bootloaderReadVerified: false,
    });
    expect(normal.bootloaderDetected).toBe(false);
    expect(normal.normalWritesBlocked).toBe(false);
    expect(normal.restoreAvailable).toBe(false);
  });
});
