import type { DeviceManifest } from '../../domain/manifests';
import { hasHidUsagePage, isGenericGamepadHid, type HidIdentity } from '../drivers/types';

function manifestMatchesNormalHid(
  manifest: DeviceManifest,
  hid: HidIdentity | null | undefined,
): boolean {
  if (!hid) {
    return false;
  }
  const match = manifest.match;
  if (match.fallback) {
    return true;
  }
  if (hid.vendorId !== match.vendorId) {
    return false;
  }
  if (match.productIds && !match.productIds.includes(hid.productId ?? -1)) {
    return false;
  }
  if (match.usagePages && !match.usagePages.some((page) => hasHidUsagePage(hid, page))) {
    return false;
  }
  if (match.requireGamepadCollection && !isGenericGamepadHid(hid)) {
    return false;
  }
  return true;
}

/** True when a HID device matches a built-in manifest's declared bootloader block. */
export function manifestMatchesBootloader(
  manifest: DeviceManifest,
  hid: HidIdentity | null | undefined,
): boolean {
  if (!hid || !manifest.bootloader || manifest.match.fallback || manifest.origin !== 'builtin') {
    return false;
  }
  if (hid.vendorId !== manifest.match.vendorId) {
    return false;
  }
  if (hid.productId !== manifest.bootloader.bootloaderPid) {
    return false;
  }
  return hasHidUsagePage(hid, manifest.bootloader.usagePage);
}

/** True when a HID device matches a manifest's VID/PID, usage page, collection, or bootloader rules. */
export function manifestMatchesHid(
  manifest: DeviceManifest,
  hid: HidIdentity | null | undefined,
): boolean {
  return manifestMatchesNormalHid(manifest, hid) || manifestMatchesBootloader(manifest, hid);
}

/** Returns the matching manifest, or the built-in fallback when no vendor manifest wins. */
export function findManifestForHid(
  manifests: readonly DeviceManifest[],
  hid: HidIdentity | null | undefined,
): DeviceManifest | null {
  if (!hid) {
    return null;
  }
  const vendorManifests = manifests.filter((manifest) => !manifest.match.fallback);
  for (const manifest of vendorManifests) {
    try {
      if (manifestMatchesHid(manifest, hid)) {
        return manifest;
      }
    } catch {
      // A broken matcher must not stop detection.
    }
  }
  return manifests.find((manifest) => manifest.match.fallback) ?? null;
}

/** True when a manifest describes a verified channel for this device (not a custom draft). */
export function manifestChannelVerified(
  manifest: DeviceManifest | null,
  hid: HidIdentity | null | undefined,
): boolean {
  if (!manifest || manifest.match.fallback || manifest.origin !== 'builtin') {
    return false;
  }
  if (manifest.evidence !== 'hardware-verified') {
    return false;
  }
  if (!manifestMatchesNormalHid(manifest, hid)) {
    return false;
  }
  if (manifest.onboard) {
    return true;
  }
  return Boolean(manifest.probes && manifest.probes.length > 0);
}
