import { describe, expect, it } from 'vitest';
import { DeviceManifestSchema, type DeviceManifest } from '../../domain/manifests';
import { createOnboardBackup, serializeOnboardBackup } from './backup';
import {
  backupMatchesManifest,
  evaluateRecoveryRestoreGate,
  MAX_RECOVERY_BACKUP_FILE_BYTES,
  validateRecoveryBackupText,
} from './backupValidation';
import { executeVerifiedBootloaderRestore } from './bootloaderRestore';
import {
  buildRecoveryReceipt,
  DEFAULT_EXTERNAL_RECOVERY_STEPS,
  recoveryReceiptFilename,
  serializeRecoveryReceipt,
} from './recoveryReceipt';
import type { OnboardTransport } from './types';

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

const U2C_RESTORE_VERIFIED: DeviceManifest = DeviceManifestSchema.parse({
  ...U2C,
  bootloader: { ...U2C.bootloader, restoreProtocolVerified: true },
});

const IMAGE = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);

async function makeBackup(overrides: { driverId?: string; productId?: number } = {}) {
  return createOnboardBackup({
    driverId: overrides.driverId ?? '8bitdo-u2c',
    controller: {
      vendorId: 0x2dc8,
      productId: overrides.productId ?? 0x310a,
      productName: '8BitDo Ultimate 2C',
      firmwareLabel: 'v1.09',
      transport: 'usb',
    },
    descriptorSha256: 'a'.repeat(64),
    sections: [{ id: 'image', offset: 0, data: IMAGE }],
  });
}

function createMockTransport(initial: Uint8Array) {
  const record = Uint8Array.from(initial);
  let commits = 0;
  const transport: OnboardTransport = {
    readRecord: async () => Uint8Array.from(record),
    writeChunk: async (offset, data) => {
      record.set(data, offset);
    },
    commit: async () => {
      commits += 1;
    },
  };
  return {
    transport,
    getRecord: () => Uint8Array.from(record),
    getCommits: () => commits,
  };
}

describe('recovery backup validation', () => {
  it('accepts a valid stock backup that matches the manifest', async () => {
    const backup = await makeBackup();
    const result = await validateRecoveryBackupText(serializeOnboardBackup(backup), U2C, {
      filename: 'stock-u2c.json',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sha256).toBe(backup.sha256);
      expect(result.filename).toBe('stock-u2c.json');
      expect(result.modelMatch).toContain('8bitdo-u2c');
      expect(result.sections.image).toEqual(IMAGE);
    }
  });

  it('accepts a backup whose controller VID/PID matches the manifest', async () => {
    const backup = await makeBackup({ driverId: 'unknown-driver', productId: 0x3208 });
    expect(backupMatchesManifest(backup, U2C)).toBe(true);
    const result = await validateRecoveryBackupText(serializeOnboardBackup(backup), U2C);
    expect(result.ok).toBe(true);
  });

  it('rejects a backup for a different model or wrong session digest', async () => {
    const wrongModel = await makeBackup({ driverId: '8bitdo-u2-wireless', productId: 0x310b });
    const modelResult = await validateRecoveryBackupText(serializeOnboardBackup(wrongModel), U2C);
    expect(modelResult.ok).toBe(false);
    if (!modelResult.ok) {
      expect(modelResult.reason).toContain('not for the 8BitDo Ultimate 2C model');
    }
    const backup = await makeBackup();
    const digestResult = await validateRecoveryBackupText(serializeOnboardBackup(backup), U2C, {
      expectedSha256: 'b'.repeat(64),
    });
    expect(digestResult.ok).toBe(false);
  });

  it('rejects tampered backup data, empty files, and files over 2 MiB', async () => {
    const backup = await makeBackup();
    const tampered = { ...backup, sections: [{ ...backup.sections[0]!, data: 'AAAAAAAAAAA=' }] };
    const tamperedResult = await validateRecoveryBackupText(JSON.stringify(tampered), U2C);
    expect(tamperedResult.ok).toBe(false);
    if (!tamperedResult.ok) {
      expect(tamperedResult.reason).toContain('SHA-256');
    }
    expect((await validateRecoveryBackupText('', U2C)).ok).toBe(false);
    expect(
      (await validateRecoveryBackupText('a'.repeat(MAX_RECOVERY_BACKUP_FILE_BYTES + 1), U2C)).ok,
    ).toBe(false);
  });
});

describe('recovery restore gate and verified restore', () => {
  it('blocks restore when restoreProtocolVerified is false', () => {
    const gate = evaluateRecoveryRestoreGate({
      manifest: U2C,
      backupValidated: true,
      bootloaderDetected: true,
      confirmed: true,
    });
    expect(gate.available).toBe(false);
    expect(gate.reasons.join(' ')).toContain('not verified');
  });

  it('requires validation, bootloader mode, and confirmation when verified', () => {
    const missing = evaluateRecoveryRestoreGate({
      manifest: U2C_RESTORE_VERIFIED,
      backupValidated: false,
      bootloaderDetected: false,
      confirmed: false,
    });
    expect(missing.available).toBe(false);
    expect(missing.reasons.length).toBe(3);
    expect(
      evaluateRecoveryRestoreGate({
        manifest: U2C_RESTORE_VERIFIED,
        backupValidated: true,
        bootloaderDetected: true,
        confirmed: true,
      }).available,
    ).toBe(true);
  });

  it('runs a verified restore with read-back and commits only after verification', async () => {
    const mock = createMockTransport(Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]));
    const outcome = await executeVerifiedBootloaderRestore({
      manifest: U2C_RESTORE_VERIFIED,
      transport: mock.transport,
      currentRecord: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]),
      backupImage: IMAGE,
      backupValidated: true,
      bootloaderDetected: true,
      confirmed: true,
    });
    expect(outcome.status).toBe('verified');
    expect(mock.getRecord()).toEqual(IMAGE);
    expect(mock.getCommits()).toBe(1);

    const blocked = createMockTransport(Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]));
    const blockedOutcome = await executeVerifiedBootloaderRestore({
      manifest: U2C,
      transport: blocked.transport,
      currentRecord: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]),
      backupImage: IMAGE,
      backupValidated: true,
      bootloaderDetected: true,
      confirmed: true,
    });
    expect(blockedOutcome.status).toBe('failed');
    expect(blocked.getCommits()).toBe(0);
    expect(blocked.getRecord()).toEqual(Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]));
  });
});

describe('recovery checklist and checksum receipt', () => {
  it('builds a receipt with checksums, entry steps, and no firmware bytes', async () => {
    const backup = await makeBackup();
    const receipt = buildRecoveryReceipt({
      manifest: U2C,
      backup,
      filename: 'stock-u2c.json',
      now: new Date('2027-01-01T00:00:00.000Z'),
    });
    expect(receipt.format).toBe('open2c-recovery-receipt');
    expect(receipt.controller).toBe('8BitDo Ultimate 2C');
    expect(receipt.manifestId).toBe('8bitdo-u2c');
    expect(receipt.bootloader.vidPid).toBe('2DC8:3208');
    expect(receipt.bootloader.usagePageHex).toBe('0x008C');
    expect(receipt.entryComboSteps).toHaveLength(3);
    expect(receipt.backup.filename).toBe('stock-u2c.json');
    expect(receipt.backup.sha256).toBe(backup.sha256);
    expect(receipt.checks).toEqual({ sha256: 'match', model: 'match' });
    expect(receipt.restoreProtocolVerified).toBe(false);
    expect(receipt.externalRecoverySteps).toEqual(
      expect.arrayContaining([...DEFAULT_EXTERNAL_RECOVERY_STEPS]),
    );
    const text = serializeRecoveryReceipt(receipt);
    expect(text).not.toContain('base64');
    expect(text).not.toContain('AQIDBAUGBwg');
    expect(text).toContain('No firmware bytes are included');
    expect(recoveryReceiptFilename('8bitdo-u2c')).toBe('open2c-recovery-receipt-8bitdo-u2c.json');
  });

  it('refuses to build a receipt for a manifest without a bootloader block', async () => {
    const backup = await makeBackup();
    const noBootloader = DeviceManifestSchema.parse({ ...U2C, bootloader: undefined });
    expect(() => buildRecoveryReceipt({ manifest: noBootloader, backup, filename: 'x.json' })).toThrow(
      'bootloader',
    );
  });
});
