import type { DeviceManifest } from '../../domain/manifests';
import type { OnboardBackup } from '../../domain/onboard';
import { parseOnboardBackupText } from './backup';

/** Strict validation of a user-selected stock backup file for bootloader recovery. Pure. */

export const MAX_RECOVERY_BACKUP_FILE_BYTES = 2 * 1024 * 1024;

export type RecoveryBackupValidation =
  | {
      ok: true;
      filename: string;
      sha256: string;
      modelMatch: string;
      backup: OnboardBackup;
      sections: Record<string, Uint8Array>;
    }
  | { ok: false; reason: string };

/** True when the backup header names this manifest's model. */
export function backupMatchesManifest(backup: OnboardBackup, manifest: DeviceManifest): boolean {
  if (backup.driverId === manifest.id) {
    return true;
  }
  if (backup.controller.vendorId !== manifest.match.vendorId) {
    return false;
  }
  if (manifest.match.productIds?.includes(backup.controller.productId)) {
    return true;
  }
  return manifest.bootloader?.bootloaderPid === backup.controller.productId;
}

export async function validateRecoveryBackupText(
  text: string,
  manifest: DeviceManifest,
  options: { filename?: string; expectedSha256?: string | null } = {},
): Promise<RecoveryBackupValidation> {
  const filename = options.filename ?? 'backup.json';
  if (typeof text !== 'string' || text.length === 0) {
    return { ok: false, reason: 'Backup file is empty.' };
  }
  if (new TextEncoder().encode(text).length > MAX_RECOVERY_BACKUP_FILE_BYTES) {
    return { ok: false, reason: 'Backup file is larger than 2 MiB.' };
  }
  const parsed = await parseOnboardBackupText(text);
  if (!parsed.ok) {
    return { ok: false, reason: parsed.reason };
  }
  const { backup, sections } = parsed;
  if (!backupMatchesManifest(backup, manifest)) {
    return { ok: false, reason: `This backup is not for the ${manifest.name} model.` };
  }
  if (options.expectedSha256 && backup.sha256 !== options.expectedSha256) {
    return {
      ok: false,
      reason: 'The backup SHA-256 does not match the backup captured in this session.',
    };
  }
  const modelMatch =
    backup.driverId === manifest.id
      ? `Driver ${backup.driverId} matches manifest ${manifest.id}.`
      : `Controller ${backup.controller.vendorId.toString(16).toUpperCase()}:${backup.controller.productId
          .toString(16)
          .toUpperCase()} matches manifest ${manifest.id}.`;
  return { ok: true, filename, sha256: backup.sha256, modelMatch, backup, sections };
}

export interface RecoveryRestoreGateInput {
  manifest: DeviceManifest;
  backupValidated: boolean;
  bootloaderDetected: boolean;
  confirmed: boolean;
}

/** Restore runs only when the manifest marks its restore protocol as hardware-verified. */
export function evaluateRecoveryRestoreGate(input: RecoveryRestoreGateInput): {
  available: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!input.manifest.bootloader) {
    reasons.push('This manifest does not declare a bootloader restore path.');
  } else if (!input.manifest.bootloader.restoreProtocolVerified) {
    reasons.push(
      'The bootloader restore path is not verified for this model. Use the recovery receipt and the documented external steps.',
    );
  }
  if (!input.backupValidated) {
    reasons.push('Validate a stock backup file first.');
  }
  if (!input.bootloaderDetected) {
    reasons.push('Connect the controller in bootloader mode first.');
  }
  if (input.manifest.bootloader?.restoreProtocolVerified && !input.confirmed) {
    reasons.push('Confirm the restore check box to start the verified restore.');
  }
  return { available: reasons.length === 0, reasons };
}
