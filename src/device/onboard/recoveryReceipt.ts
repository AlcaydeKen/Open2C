import { formatVidPid, type DeviceManifest } from '../../domain/manifests';
import type { OnboardBackup } from '../../domain/onboard';

/** Verified Recovery Checklist and Checksum Receipt. Never contains firmware bytes. Pure. */

export const RECOVERY_RECEIPT_FORMAT = 'open2c-recovery-receipt';
export const RECOVERY_RECEIPT_VERSION = 1;

export const DEFAULT_EXTERNAL_RECOVERY_STEPS: readonly string[] = [
  'Keep the controller connected in bootloader mode. Do not unplug it during recovery.',
  'Use the official 8BitDo firmware update tool or the documented external recovery steps to restore the validated stock backup.',
];

export interface RecoveryReceipt {
  format: typeof RECOVERY_RECEIPT_FORMAT;
  version: typeof RECOVERY_RECEIPT_VERSION;
  generatedAt: string;
  controller: string;
  manifestId: string;
  bootloader: {
    vendorId: number;
    productId: number;
    usagePage: number;
    vidPid: string;
    usagePageHex: string;
  };
  entryComboSteps: Array<{ label: string; detail: string }>;
  backup: {
    filename: string;
    sha256: string;
    createdAt: string;
    driverId: string;
    controllerVidPid: string;
  };
  checks: { sha256: 'match'; model: 'match' };
  restoreProtocolVerified: boolean;
  externalRecoverySteps: string[];
  notice: string;
}

export interface RecoveryReceiptInput {
  manifest: DeviceManifest;
  backup: OnboardBackup;
  filename: string;
  now?: Date;
}

export function buildRecoveryReceipt(input: RecoveryReceiptInput): RecoveryReceipt {
  const { manifest, backup } = input;
  const bootloader = manifest.bootloader;
  if (!bootloader) {
    throw new Error('This manifest does not declare a bootloader block.');
  }
  const vendorId = manifest.match.vendorId;
  const notes = bootloader.display?.recoveryNotes ?? [];
  return {
    format: RECOVERY_RECEIPT_FORMAT,
    version: RECOVERY_RECEIPT_VERSION,
    generatedAt: (input.now ?? new Date()).toISOString(),
    controller: manifest.name,
    manifestId: manifest.id,
    bootloader: {
      vendorId,
      productId: bootloader.bootloaderPid,
      usagePage: bootloader.usagePage,
      vidPid: formatVidPid(vendorId, bootloader.bootloaderPid),
      usagePageHex: `0x${bootloader.usagePage.toString(16).toUpperCase().padStart(4, '0')}`,
    },
    entryComboSteps: bootloader.entryComboSteps.map((step) => ({
      label: step.label,
      detail: step.detail,
    })),
    backup: {
      filename: input.filename,
      sha256: backup.sha256,
      createdAt: backup.createdAt,
      driverId: backup.driverId,
      controllerVidPid: formatVidPid(backup.controller.vendorId, backup.controller.productId),
    },
    checks: { sha256: 'match', model: 'match' },
    restoreProtocolVerified: bootloader.restoreProtocolVerified,
    externalRecoverySteps: [...notes, ...DEFAULT_EXTERNAL_RECOVERY_STEPS],
    notice:
      'Metadata and checksums only. No firmware bytes are included. Open2C sends no unverified erase or flash commands.',
  };
}

export function serializeRecoveryReceipt(receipt: RecoveryReceipt): string {
  return `${JSON.stringify(receipt, null, 2)}\n`;
}

export function recoveryReceiptFilename(manifestId: string): string {
  const safeId = manifestId.replace(/[^a-z0-9-]/gi, '-');
  return `open2c-recovery-receipt-${safeId}.json`;
}
