import type { DeviceManifest } from '../../domain/manifests';

export type ReadinessStepStatus = 'done' | 'current' | 'blocked';

export interface ReadinessStep {
  id: 'manifest' | 'channel' | 'backup' | 'ready';
  label: string;
  status: ReadinessStepStatus;
  reason: string;
}

export interface ReadinessInput {
  matchedManifest: DeviceManifest | null;
  channelVerified: boolean;
  backupDownloaded: boolean;
  backupReverified: boolean;
  backupMatchesBaseline: boolean;
  writeReady: boolean;
}

export const READINESS_STEP_LABELS = [
  'Manifest Matched',
  'Channel Verified',
  'Backup & SHA-256 Verified',
  'Ready to Write',
] as const;

/**
 * Pure 4-step readiness pipeline for a single controller. Custom manifests and
 * unverified built-ins never pass Channel Verified or Ready to Write.
 */
export function evaluateDeviceReadiness(input: ReadinessInput): ReadinessStep[] {
  const manifest = input.matchedManifest;
  const isVendorManifest = Boolean(manifest && !manifest.match.fallback);
  const manifestOk = isVendorManifest;
  const manifestReason = manifestOk
    ? `${manifest?.name ?? 'Manifest'} matched.`
    : 'No vendor manifest matches this device. It stays on the Gamepad API fallback.';

  const channelOk = manifestOk && input.channelVerified;
  let channelReason: string;
  if (!manifestOk) {
    channelReason = 'Match a manifest first.';
  } else if (input.channelVerified) {
    channelReason = 'A hardware-verified built-in manifest matches this channel.';
  } else if (manifest?.origin === 'custom') {
    channelReason = 'Custom manifests never verify a write channel.';
  } else if (manifest?.evidence !== 'hardware-verified') {
    channelReason = 'Protocol reference only. Hardware capture (G1) is pending for this device.';
  } else {
    channelReason = 'The config endpoint or descriptor does not match this manifest.';
  }

  const backupOk =
    channelOk && input.backupDownloaded && input.backupReverified && input.backupMatchesBaseline;
  let backupReason: string;
  if (!channelOk) {
    backupReason = 'Verify the channel first.';
  } else if (backupOk) {
    backupReason = 'Backup downloaded, re-hashed, and matches the current record.';
  } else if (!input.backupDownloaded) {
    backupReason = 'Download a full backup for this device first.';
  } else if (!input.backupReverified || !input.backupMatchesBaseline) {
    backupReason = 'Re-select and verify the downloaded backup file.';
  } else {
    backupReason = 'Backup does not match the current controller record.';
  }

  const readyOk = manifestOk && backupOk && input.writeReady;
  let readyReason: string;
  if (!manifestOk) {
    readyReason = 'Match a manifest first.';
  } else if (manifest?.origin === 'custom') {
    readyReason = 'Custom manifests stay at Ready to Write = false.';
  } else if (!backupOk) {
    readyReason = 'Complete the backup and SHA-256 check first.';
  } else if (!input.writeReady) {
    readyReason =
      'Writes stay disabled until hardware verification gates G1 and G2 pass for this firmware and descriptor.';
  } else {
    readyReason = 'All gates pass. Guarded writes are enabled for this session.';
  }

  const steps: Array<{ id: ReadinessStep['id']; label: string; ok: boolean; prereq: boolean; reason: string }> = [
    { id: 'manifest', label: READINESS_STEP_LABELS[0], ok: manifestOk, prereq: true, reason: manifestReason },
    { id: 'channel', label: READINESS_STEP_LABELS[1], ok: channelOk, prereq: manifestOk, reason: channelReason },
    {
      id: 'backup',
      label: READINESS_STEP_LABELS[2],
      ok: backupOk,
      prereq: channelOk,
      reason: backupReason,
    },
    { id: 'ready', label: READINESS_STEP_LABELS[3], ok: readyOk, prereq: backupOk, reason: readyReason },
  ];

  return steps.map((step) => ({
    id: step.id,
    label: step.label,
    status: step.ok ? 'done' : step.prereq ? 'current' : 'blocked',
    reason: step.reason,
  }));
}

export function overallReadiness(steps: readonly ReadinessStep[]): 'ready' | 'blocked' {
  return steps.length > 0 && steps.every((step) => step.status === 'done') ? 'ready' : 'blocked';
}
