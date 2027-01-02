import { formatVidPid, type DeviceManifest } from '../../domain/manifests';
import { BUILTIN_MANIFESTS } from '../manifests/builtin';
import type { CapabilityTier } from './types';

export type EvidenceStatus = 'Hardware verified' | 'Protocol reference — capture pending' | 'Fallback only';

export interface ControllerCatalogEntry {
  driverId: string;
  name: string;
  vidPids: readonly string[];
  connectionModes: readonly string[];
  tier: CapabilityTier;
  tierLabel: string;
  evidence: EvidenceStatus;
  protocolSummary: string;
  reports: readonly string[];
  commands: readonly string[];
  telemetry: readonly string[];
  preview: readonly string[];
  write: readonly string[];
  limitations: readonly string[];
  safety: readonly string[];
  origin?: 'builtin' | 'custom';
}

const TIER_LABELS_BY_TIER: Record<CapabilityTier, string> = {
  'onboard-read-write': 'Onboard Read/Write',
  'vendor-read-only': 'Vendor Read-Only Telemetry',
  'universal-gamepad': 'Universal Gamepad Fallback',
  bootloader: 'Bootloader Mode',
};

function catalogEvidence(manifest: DeviceManifest): EvidenceStatus {
  if (manifest.evidence === 'hardware-verified') {
    return 'Hardware verified';
  }
  if (manifest.evidence === 'fallback') {
    return 'Fallback only';
  }
  return 'Protocol reference — capture pending';
}

function catalogTier(manifest: DeviceManifest): CapabilityTier {
  if (manifest.match.fallback) {
    return 'universal-gamepad';
  }
  const caps = manifest.capabilities;
  if (caps.readVerified && caps.writeVerified && manifest.origin === 'builtin') {
    return 'onboard-read-write';
  }
  if (caps.readVerified || caps.readOnlyProbes || caps.telemetry) {
    return 'vendor-read-only';
  }
  return 'universal-gamepad';
}

/** Maps a validated manifest to a catalog entry for the explorer and Device Switcher. */
export function catalogEntryFromManifest(manifest: DeviceManifest): ControllerCatalogEntry {
  const tier = catalogTier(manifest);
  const display = manifest.display;
  const probes = manifest.probes ?? [];
  const vidPids = manifest.match.fallback
    ? ['Any Gamepad API controller', 'Generic HID gamepad']
    : manifest.match.productIds
      ? manifest.match.productIds.map((productId) =>
          formatVidPid(manifest.match.vendorId, productId),
        )
      : [`${formatVidPid(manifest.match.vendorId, 0).split(':')[0]}:*`];
  return {
    driverId: manifest.id,
    name: manifest.name,
    vidPids,
    connectionModes: display?.connectionModes ?? ['WebHID'],
    tier,
    tierLabel: TIER_LABELS_BY_TIER[tier],
    evidence: catalogEvidence(manifest),
    protocolSummary: display?.protocolSummary ?? `${manifest.name} device manifest.`,
    reports: display?.telemetry ?? [],
    commands: probes.map(
      (probe) =>
        `${probe.id}: ${probe.outputReportId.toString(16).padStart(2, '0').toUpperCase()} ${probe.commandHex.toUpperCase()}`,
    ),
    telemetry: display?.telemetry ?? [],
    preview: display?.preview ?? [],
    write: display?.onboardWrites ?? [],
    limitations: display?.limitations ?? [],
    safety: display?.safety?.length ? display.safety : ['No vendor writes or probes are defined.'],
    origin: manifest.origin,
  };
}

/** Pure, offline catalog of every built-in driver manifest. No network data. */
export const CONTROLLER_CATALOG: readonly ControllerCatalogEntry[] =
  BUILTIN_MANIFESTS.map(catalogEntryFromManifest);

/** Adds custom manifest entries after the built-in catalog. */
export function getCatalogEntries(
  customManifests: readonly DeviceManifest[] = [],
): ControllerCatalogEntry[] {
  return [...CONTROLLER_CATALOG, ...customManifests.map(catalogEntryFromManifest)];
}

export function getCatalogEntry(
  driverId: string,
  customManifests: readonly DeviceManifest[] = [],
): ControllerCatalogEntry | null {
  return (
    getCatalogEntries(customManifests).find((entry) => entry.driverId === driverId) ?? null
  );
}
