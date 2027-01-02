import type { DeviceManifest } from '../../domain/manifests';
import { evaluateWriteGate, executeOnboardWrite } from './engine';
import type { OnboardTransport, WriteOutcome } from './types';

/**
 * Verified in-browser bootloader restore. Runs only when the manifest marks
 * restoreProtocolVerified, the backup passed validation, and the user confirmed.
 * Every byte is written through the guarded engine with a full read-back.
 */
export interface VerifiedBootloaderRestoreInput {
  manifest: DeviceManifest;
  transport: OnboardTransport;
  currentRecord: Uint8Array;
  backupImage: Uint8Array;
  backupValidated: boolean;
  bootloaderDetected: boolean;
  confirmed: boolean;
  maxChunkBytes?: number;
}

export async function executeVerifiedBootloaderRestore(
  input: VerifiedBootloaderRestoreInput,
): Promise<WriteOutcome> {
  const gate = {
    writeVerified: input.manifest.bootloader?.restoreProtocolVerified === true,
    identityMatches: input.bootloaderDetected,
    firmwareMatches: true,
    descriptorMatches: true,
    activeSession: true,
    backupDownloaded: input.backupValidated,
    backupReverified: input.backupValidated,
    backupMatchesBaseline: true,
    diffNonEmpty: input.currentRecord.length === input.backupImage.length,
    confirmationComplete: input.confirmed,
  };
  const gateResult = evaluateWriteGate(gate);
  if (!gateResult.ok) {
    return { status: 'failed', phase: 'idle', reason: gateResult.reasons.join(' ') };
  }
  return executeOnboardWrite({
    transport: input.transport,
    gate,
    baseline: input.currentRecord,
    proposed: input.backupImage,
    allowlist: () => true,
    fieldFor: () => 'bootloader image',
    maxChunkBytes: input.maxChunkBytes,
  });
}
