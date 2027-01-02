import { create } from 'zustand';
import type { DeviceManifest } from '../domain/manifests';
import type { OnboardBackup } from '../domain/onboard';
import {
  evaluateRecoveryRestoreGate,
  validateRecoveryBackupText,
} from '../device/onboard/backupValidation';
import { executeVerifiedBootloaderRestore } from '../device/onboard/bootloaderRestore';
import {
  buildRecoveryReceipt,
  recoveryReceiptFilename,
  serializeRecoveryReceipt,
} from '../device/onboard/recoveryReceipt';
import type { OnboardTransport, WriteOutcome } from '../device/onboard/types';
import { serializeOnboardBackup } from '../device/onboard/backup';
import {
  baselineBackupFilename,
  createBaselineRecoveryBackup,
  type BaselineRecoveryBackupInput,
} from '../device/onboard/baselineBackup';
import { downloadTextFile } from '../lib/download';

export interface RecoveryValidationView {
  ok: boolean;
  filename: string;
  sha256: string | null;
  message: string;
  backup: OnboardBackup | null;
  sections: Record<string, Uint8Array> | null;
}

export interface RecoveryState {
  guideStep: number;
  validation: RecoveryValidationView | null;
  restoreConfirmed: boolean;
  notice: string | null;
  error: string | null;
  outcome: WriteOutcome | null;
  setGuideStep: (step: number) => void;
  nextStep: (totalSteps: number) => void;
  previousStep: () => void;
  resetGuide: () => void;
  validateBackupText: (
    text: string,
    manifest: DeviceManifest,
    options?: { filename?: string; expectedSha256?: string | null },
  ) => Promise<RecoveryValidationView>;
  setRestoreConfirmed: (confirmed: boolean) => void;
  restoreVerifiedBackup: (input: {
    manifest: DeviceManifest;
    bootloaderDetected: boolean;
    transport: OnboardTransport | null;
    currentRecord: Uint8Array | null;
  }) => Promise<WriteOutcome | null>;
  exportRecoveryReceipt: (manifest: DeviceManifest) => void;
  downloadBaselineBackup: (input: BaselineRecoveryBackupInput) => Promise<OnboardBackup | null>;
  clearNotices: () => void;
}

export function createInitialRecoveryState(): Pick<
  RecoveryState,
  'guideStep' | 'validation' | 'restoreConfirmed' | 'notice' | 'error' | 'outcome'
> {
  return {
    guideStep: 0,
    validation: null,
    restoreConfirmed: false,
    notice: null,
    error: null,
    outcome: null,
  };
}

export const useRecoveryStore = create<RecoveryState>((set, get) => ({
  ...createInitialRecoveryState(),

  setGuideStep: (step) => set({ guideStep: Math.max(0, step), notice: null, error: null }),

  nextStep: (totalSteps) =>
    set((state) => ({
      guideStep: Math.min(Math.max(0, totalSteps - 1), state.guideStep + 1),
      notice: null,
      error: null,
    })),

  previousStep: () =>
    set((state) => ({ guideStep: Math.max(0, state.guideStep - 1), notice: null, error: null })),

  resetGuide: () => set({ guideStep: 0, notice: null, error: null }),

  validateBackupText: async (text, manifest, options = {}) => {
    const result = await validateRecoveryBackupText(text, manifest, options);
    const view: RecoveryValidationView = result.ok
      ? {
          ok: true,
          filename: result.filename,
          sha256: result.sha256,
          message: `Backup verified. SHA-256 match. ${result.modelMatch}`,
          backup: result.backup,
          sections: result.sections,
        }
      : {
          ok: false,
          filename: options.filename ?? 'backup.json',
          sha256: null,
          message: result.reason,
          backup: null,
          sections: null,
        };
    set({
      validation: view,
      restoreConfirmed: false,
      outcome: null,
      notice: null,
      error: null,
    });
    return view;
  },

  setRestoreConfirmed: (confirmed) => set({ restoreConfirmed: confirmed }),

  restoreVerifiedBackup: async ({ manifest, bootloaderDetected, transport, currentRecord }) => {
    const state = get();
    const validation = state.validation;
    const gate = evaluateRecoveryRestoreGate({
      manifest,
      backupValidated: Boolean(validation?.ok),
      bootloaderDetected,
      confirmed: state.restoreConfirmed,
    });
    if (!gate.available) {
      set({ error: gate.reasons.join(' '), outcome: null });
      return null;
    }
    if (!transport || !currentRecord || !validation?.sections) {
      set({
        error:
          'No verified restore transport is available for this controller in this build. Use the recovery receipt.',
        outcome: null,
      });
      return null;
    }
    const sectionIds = Object.keys(validation.sections);
    if (sectionIds.length !== 1) {
      set({
        error: 'The backup has multiple sections. This restore path expects one full image.',
        outcome: null,
      });
      return null;
    }
    const backupImage = validation.sections[sectionIds[0]!]!;
    const outcome = await executeVerifiedBootloaderRestore({
      manifest,
      transport,
      currentRecord,
      backupImage,
      backupValidated: true,
      bootloaderDetected,
      confirmed: state.restoreConfirmed,
      maxChunkBytes: manifest.onboard?.maxChunkBytes,
    });
    set({
      outcome,
      error: outcome.status === 'failed' ? (outcome.reason ?? 'The restore failed.') : null,
      notice:
        outcome.status === 'verified'
          ? 'Restore verified. The controller read-back matches the backup SHA-256.'
          : null,
    });
    return outcome;
  },

  exportRecoveryReceipt: (manifest) => {
    const validation = get().validation;
    if (!validation?.ok || !validation.backup) {
      set({ error: 'Validate a stock backup file before exporting the recovery receipt.' });
      return;
    }
    if (!manifest.bootloader) {
      set({ error: 'This manifest does not declare a bootloader. The receipt was not exported.' });
      return;
    }
    try {
      const receipt = buildRecoveryReceipt({
        manifest,
        backup: validation.backup,
        filename: validation.filename,
      });
      downloadTextFile(
        recoveryReceiptFilename(manifest.id),
        serializeRecoveryReceipt(receipt),
        'application/json',
      );
      set({
        notice: 'Recovery checklist and checksum receipt downloaded.',
        error: null,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Could not build the recovery receipt.',
      });
    }
  },

  downloadBaselineBackup: async (input) => {
    try {
      const backup = await createBaselineRecoveryBackup(input);
      downloadTextFile(
        baselineBackupFilename(input.manifest.id),
        serializeOnboardBackup(backup),
        'application/json',
      );
      set({
        notice:
          'Baseline configuration and probe snapshot downloaded. It is not raw flash firmware bytes.',
        error: null,
      });
      return backup;
    } catch (error) {
      set({
        error:
          error instanceof Error ? error.message : 'Could not build the baseline backup snapshot.',
      });
      return null;
    }
  },

  clearNotices: () => set({ notice: null, error: null }),
}));
