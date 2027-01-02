import { describe, expect, it } from 'vitest';
import { DeviceManifestSchema } from '../../domain/manifests';
import { parseOnboardBackupText, serializeOnboardBackup } from './backup';
import {
  BASELINE_SNAPSHOT_FORMAT,
  BASELINE_SNAPSHOT_LABEL,
  BASELINE_SNAPSHOT_SECTION_ID,
  baselineBackupFilename,
  createBaselineRecoveryBackup,
} from './baselineBackup';
import { validateRecoveryBackupText } from './backupValidation';
import type { DeviceProbeResults } from '../hid/probes';

const U2C = DeviceManifestSchema.parse({
  format: 'open2c-device-manifest',
  version: 1,
  id: '8bitdo-u2c',
  name: '8BitDo Ultimate 2C',
  evidence: 'hardware-verified',
  origin: 'builtin',
  match: { vendorId: 0x2dc8, productIds: [0x310a], usagePages: [0xff7a] },
  capabilities: { readVerified: true, writeVerified: false, readOnlyProbes: true, telemetry: true },
  bootloader: {
    bootloaderPid: 0x3208,
    usagePage: 0x008c,
    entryComboSteps: [
      { label: 'Unplug USB', detail: 'Disconnect the USB cable.' },
      { label: 'Hold L1 + R1 while connecting wired USB', detail: 'Keep both buttons held.' },
      { label: 'Check for bootloader 2DC8:3208', detail: 'Release the buttons.' },
    ],
    restoreProtocolVerified: false,
  },
});

const PROBES: DeviceProbeResults = {
  identify: {
    requestHex: '8105002101',
    replyHex: '226d0000001b3001',
    firmwareByte: 0x6d,
    firmwareLabel: 'v1.09',
  },
  c1: { requestHex: '8105c100', replyHex: '050000c1', matched: true },
};

describe('baseline recovery backup snapshot', () => {
  it('creates a valid SHA-256 backup that captures manifest, device, and probe metadata', async () => {
    const backup = await createBaselineRecoveryBackup({
      manifest: U2C,
      connection: {
        vendorId: 0x2dc8,
        productId: 0x310a,
        productName: '8BitDo Ultimate 2C',
        firmwareLabel: 'v1.09',
        transport: 'usb',
      },
      probes: PROBES,
      now: new Date('2027-01-02T00:00:00.000Z'),
    });
    expect(backup.driverId).toBe('8bitdo-u2c');
    expect(backup.controller.firmwareLabel).toBe('v1.09');
    expect(backup.sections).toHaveLength(1);
    expect(backup.sections[0]!.id).toBe(BASELINE_SNAPSHOT_SECTION_ID);

    const parsed = await parseOnboardBackupText(serializeOnboardBackup(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const snapshot = JSON.parse(
      new TextDecoder().decode(parsed.sections[BASELINE_SNAPSHOT_SECTION_ID]),
    ) as {
      format: string;
      label: string;
      manifest: { id: string; bootloaderVidPid: string; bootloaderUsagePage: string };
      device: { vidPid: string; firmwareLabel: string; connected: boolean };
      probes: {
        identify: { firmwareLabel: string; replyPresent: boolean };
        c1: { matched: boolean };
      };
    };
    expect(snapshot.format).toBe(BASELINE_SNAPSHOT_FORMAT);
    expect(snapshot.label).toBe(BASELINE_SNAPSHOT_LABEL);
    expect(snapshot.label).toContain('Not raw flash firmware bytes');
    expect(snapshot.manifest.id).toBe('8bitdo-u2c');
    expect(snapshot.manifest.bootloaderVidPid).toBe('2DC8:3208');
    expect(snapshot.manifest.bootloaderUsagePage).toBe('0x008C');
    expect(snapshot.device).toEqual({
      connected: true,
      vendorId: 0x2dc8,
      productId: 0x310a,
      vidPid: '2DC8:310A',
      productName: '8BitDo Ultimate 2C',
      firmwareLabel: 'v1.09',
      transport: 'usb',
    });
    expect(snapshot.probes.identify).toEqual({
      firmwareByte: 0x6d,
      firmwareLabel: 'v1.09',
      replyPresent: true,
    });
    expect(snapshot.probes.c1).toEqual({ matched: true, replyPresent: true });
  });

  it('validates a downloaded baseline snapshot as a matching recovery backup', async () => {
    const backup = await createBaselineRecoveryBackup({ manifest: U2C });
    expect(backup.controller.firmwareLabel).toBe('Unknown');
    const result = await validateRecoveryBackupText(serializeOnboardBackup(backup), U2C, {
      filename: baselineBackupFilename(U2C.id),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sha256).toBe(backup.sha256);
      expect(result.modelMatch).toContain('8bitdo-u2c');
    }
    expect(baselineBackupFilename('8bitdo-u2c')).toBe('open2c-baseline-backup-8bitdo-u2c.json');
  });
});
