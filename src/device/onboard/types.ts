import type { BackupController, OnboardBackup } from '../../domain/onboard';

export type WritePhase =
  | 'idle'
  | 'read'
  | 'backup'
  | 'diff'
  | 'confirm'
  | 'write'
  | 'read-back'
  | 'commit'
  | 'verify'
  | 'verified'
  | 'failed'
  | 'cancelled';

export const WRITE_PHASE_LABELS: Record<WritePhase, string> = {
  idle: 'Idle',
  read: 'Read current record',
  backup: 'Verify backup',
  diff: 'Compare changes',
  confirm: 'Confirm write',
  write: 'Write changed chunks',
  'read-back': 'Read back written regions',
  commit: 'Commit to flash',
  verify: 'Verify full record',
  verified: 'Verified',
  failed: 'Stopped',
  cancelled: 'Cancelled',
};

export interface OnboardTransport {
  readRecord(): Promise<Uint8Array>;
  writeChunk(offset: number, data: Uint8Array): Promise<void>;
  commit(): Promise<void>;
  pauseInput?(): Promise<void>;
  resumeInput?(): Promise<void>;
}

export interface WriteGateRequirements {
  writeVerified: boolean;
  identityMatches: boolean;
  firmwareMatches: boolean;
  descriptorMatches: boolean;
  activeSession: boolean;
  backupDownloaded: boolean;
  backupReverified: boolean;
  backupMatchesBaseline: boolean;
  diffNonEmpty: boolean;
  confirmationComplete: boolean;
}

export const WRITE_GATE_REQUIREMENT_LABELS: Record<keyof WriteGateRequirements, string> = {
  writeVerified: 'A hardware-verified write driver is required.',
  identityMatches: 'The controller VID/PID and usage page must match.',
  firmwareMatches: 'The firmware must match the verified allowlist.',
  descriptorMatches: 'The HID descriptor digest must match.',
  activeSession: 'An active WebHID session is required.',
  backupDownloaded: 'Download and keep the full backup first.',
  backupReverified: 'Re-select and verify the downloaded backup file.',
  backupMatchesBaseline: 'The backup must match the current controller record.',
  diffNonEmpty: 'The proposed record must differ from the current record.',
  confirmationComplete: 'Complete the explicit write confirmation.',
};

export interface WriteBackupSummary {
  backup: OnboardBackup;
  controller: BackupController;
  sections: Record<string, Uint8Array>;
}

export type WriteOutcomeStatus = 'verified' | 'failed' | 'cancelled';

export interface WriteOutcome {
  status: WriteOutcomeStatus;
  phase: WritePhase;
  reason?: string;
  changedBytes?: number;
  currentSha256?: string;
  proposedSha256?: string;
}
