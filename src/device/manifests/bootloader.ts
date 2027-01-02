import { formatVidPid, type DeviceManifest } from '../../domain/manifests';
import { collectHidUsagePages, type HidIdentity } from '../drivers/types';
import { BUILTIN_MANIFESTS } from './builtin';

/** Pure bootloader matching, detection, and entry-guide helpers. No React or DOM APIs. */

export interface BootloaderIdentity {
  vendorId: number;
  productId: number;
  usagePages: readonly number[];
}

/** Minimal device summary for detection (matches DeviceInfo from the connection store). */
export interface BootloaderDeviceSummary extends BootloaderIdentity {
  productName?: string;
}

export type BootloaderStatus = 'bootloader' | 'normal' | 'none';

export interface BootloaderDetection {
  status: BootloaderStatus;
  /** Manifest that owns the bootloader (status bootloader) or the connected model (status normal). */
  manifest: DeviceManifest | null;
  vidPid: string | null;
  message: string;
  entryVerified: boolean;
}

export type EntryStepStatus = 'done' | 'current' | 'pending';

export interface BootloaderEntryGuideStep {
  index: number;
  label: string;
  detail: string;
  holdMs?: number;
  releaseAll?: boolean;
  status: EntryStepStatus;
}

export function bootloaderPageHex(usagePage: number): string {
  return `0x${usagePage.toString(16).toUpperCase().padStart(4, '0')}`;
}

export function bootloaderIdentityFromHid(hid: HidIdentity | null | undefined): BootloaderIdentity | null {
  if (!hid || typeof hid.vendorId !== 'number') {
    return null;
  }
  return {
    vendorId: hid.vendorId,
    productId: hid.productId ?? -1,
    usagePages: collectHidUsagePages(hid),
  };
}

/** Returns the built-in manifest whose bootloader block matches this device, or null. */
export function matchBootloaderManifest(
  identity: BootloaderIdentity | null | undefined,
  manifests: readonly DeviceManifest[] = BUILTIN_MANIFESTS,
): DeviceManifest | null {
  if (!identity) {
    return null;
  }
  for (const manifest of manifests) {
    const bootloader = manifest.bootloader;
    if (!bootloader || manifest.origin !== 'builtin') {
      continue;
    }
    if (identity.vendorId !== manifest.match.vendorId) {
      continue;
    }
    if (identity.productId !== bootloader.bootloaderPid) {
      continue;
    }
    if (!identity.usagePages.includes(bootloader.usagePage)) {
      continue;
    }
    return manifest;
  }
  return null;
}

/** True when a HID identity is a declared built-in bootloader device. */
export function isBootloaderHid(
  hid: HidIdentity | null | undefined,
  manifests: readonly DeviceManifest[] = BUILTIN_MANIFESTS,
): boolean {
  return matchBootloaderManifest(bootloaderIdentityFromHid(hid), manifests) !== null;
}

function ownerForNormalDevice(
  device: BootloaderDeviceSummary,
  manifests: readonly DeviceManifest[],
): DeviceManifest | null {
  return (
    manifests.find(
      (manifest) =>
        manifest.origin === 'builtin' &&
        !manifest.match.fallback &&
        manifest.match.vendorId === device.vendorId &&
        manifest.match.productIds?.includes(device.productId),
    ) ?? null
  );
}

/** Live detection state for the recovery panel. Pure over the connected device list. */
export function evaluateBootloaderDetection(
  devices: readonly BootloaderDeviceSummary[],
  manifests: readonly DeviceManifest[] = BUILTIN_MANIFESTS,
): BootloaderDetection {
  for (const device of devices) {
    const manifest = matchBootloaderManifest(device, manifests);
    if (manifest?.bootloader) {
      const vidPid = formatVidPid(manifest.match.vendorId, manifest.bootloader.bootloaderPid);
      return {
        status: 'bootloader',
        manifest,
        vidPid,
        message: `Bootloader detected: ${vidPid} (${bootloaderPageHex(manifest.bootloader.usagePage)}). Normal writes are blocked.`,
        entryVerified: true,
      };
    }
  }
  const device = devices[0];
  if (device) {
    const vidPid = formatVidPid(device.vendorId, device.productId);
    const owner = ownerForNormalDevice(device, manifests);
    if (owner?.bootloader) {
      return {
        status: 'normal',
        manifest: owner,
        vidPid,
        message: `Normal mode device connected: ${vidPid}. Follow the ${owner.name} entry steps to enter bootloader mode.`,
        entryVerified: true,
      };
    }
    return {
      status: 'normal',
      manifest: owner,
      vidPid,
      message: `Normal mode device connected: ${vidPid}. Bootloader entry for this model is unverified.`,
      entryVerified: false,
    };
  }
  return {
    status: 'none',
    manifest: null,
    vidPid: null,
    message: 'Waiting for bootloader. Connect the controller wired and follow the entry steps.',
    entryVerified: false,
  };
}

/** First built-in manifest that declares a bootloader, used as the default guide model. */
export function defaultBootloaderManifest(
  manifests: readonly DeviceManifest[] = BUILTIN_MANIFESTS,
): DeviceManifest | null {
  return (
    manifests.find((manifest) => manifest.origin === 'builtin' && Boolean(manifest.bootloader)) ?? null
  );
}

/** Step-by-step entry guide. A detected bootloader marks every step done. */
export function buildBootloaderEntryGuide(
  manifest: DeviceManifest | null,
  currentStep: number,
  bootloaderDetected: boolean,
): BootloaderEntryGuideStep[] {
  const steps = manifest?.bootloader?.entryComboSteps ?? [];
  if (steps.length === 0) {
    return [];
  }
  const clamped = Math.max(0, Math.min(steps.length - 1, currentStep));
  return steps.map((step, index) => {
    const status: EntryStepStatus = bootloaderDetected
      ? 'done'
      : index < clamped
        ? 'done'
        : index === clamped
          ? 'current'
          : 'pending';
    return {
      index,
      label: step.label,
      detail: step.detail,
      ...(step.holdMs !== undefined ? { holdMs: step.holdMs } : {}),
      ...(step.releaseAll !== undefined ? { releaseAll: step.releaseAll } : {}),
      status,
    };
  });
}
