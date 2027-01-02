import { formatVidPid, type DeviceManifest } from '../../domain/manifests';
import type { OnboardBackup } from '../../domain/onboard';
import type { DeviceProbeResults } from '../hid/probes';
import { createOnboardBackup } from './backup';
import { sha256Hex } from './sha256';

/**
 * Baseline configuration and probe snapshot wrapped in the open2c-backup v1 format.
 * This is metadata only. It never contains raw flash firmware bytes.
 */

export const BASELINE_SNAPSHOT_SECTION_ID = 'baseline-snapshot';
export const BASELINE_SNAPSHOT_FORMAT = 'open2c-baseline-snapshot';
export const BASELINE_SNAPSHOT_LABEL =
  'Baseline configuration and probe snapshot. Not raw flash firmware bytes.';

export interface BaselineDeviceConnection {
  vendorId: number;
  productId: number;
  productName: string;
  firmwareLabel?: string | null;
  transport: 'usb' | 'dongle' | 'bootloader';
}

export interface BaselineRecoveryBackupInput {
  manifest: DeviceManifest;
  connection?: BaselineDeviceConnection | null;
  probes?: DeviceProbeResults | null;
  now?: Date;
}

function usagePageHex(usagePage: number): string {
  return `0x${usagePage.toString(16).toUpperCase().padStart(4, '0')}`;
}

export async function createBaselineRecoveryBackup(
  input: BaselineRecoveryBackupInput,
): Promise<OnboardBackup> {
  const { manifest, connection, probes } = input;
  const bootloader = manifest.bootloader;
  const vendorId = connection?.vendorId ?? manifest.match.vendorId;
  const productId =
    connection?.productId ??
    manifest.match.productIds?.[0] ??
    bootloader?.bootloaderPid ??
    manifest.match.vendorId;
  const productName = connection?.productName ?? manifest.name;
  const firmwareLabel = (connection?.firmwareLabel ?? '').trim() || 'Unknown';
  const transport = connection?.transport ?? 'usb';
  const capturedAt = (input.now ?? new Date()).toISOString();
  const snapshot = {
    format: BASELINE_SNAPSHOT_FORMAT,
    version: 1,
    kind: 'baseline-configuration-probe-snapshot',
    label: BASELINE_SNAPSHOT_LABEL,
    capturedAt,
    manifest: {
      id: manifest.id,
      name: manifest.name,
      origin: manifest.origin,
      evidence: manifest.evidence,
      vendorId: manifest.match.vendorId,
      productIds: manifest.match.productIds ?? [],
      usagePages: manifest.match.usagePages ?? [],
      bootloaderVidPid: bootloader
        ? formatVidPid(manifest.match.vendorId, bootloader.bootloaderPid)
        : null,
      bootloaderUsagePage: bootloader ? usagePageHex(bootloader.usagePage) : null,
      restoreProtocolVerified: bootloader?.restoreProtocolVerified ?? false,
    },
    device: {
      connected: Boolean(connection),
      vendorId,
      productId,
      vidPid: formatVidPid(vendorId, productId),
      productName,
      firmwareLabel,
      transport,
    },
    probes: probes
      ? {
          identify: {
            firmwareByte: probes.identify.firmwareByte,
            firmwareLabel: probes.identify.firmwareLabel,
            replyPresent: probes.identify.replyHex !== null,
          },
          c1: {
            matched: probes.c1.matched,
            replyPresent: probes.c1.replyHex !== null,
          },
        }
      : null,
  };
  const data = new TextEncoder().encode(JSON.stringify(snapshot, null, 2));
  const descriptorSha256 = await sha256Hex(data);
  return createOnboardBackup({
    driverId: manifest.id,
    controller: { vendorId, productId, productName, firmwareLabel, transport },
    descriptorSha256,
    sections: [{ id: BASELINE_SNAPSHOT_SECTION_ID, offset: 0, data }],
    now: input.now,
  });
}

export function baselineBackupFilename(manifestId: string): string {
  const safeId = manifestId.replace(/[^a-z0-9-]/gi, '-');
  return `open2c-baseline-backup-${safeId}.json`;
}
