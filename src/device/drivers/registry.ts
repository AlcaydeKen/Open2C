import type { DeviceManifest } from '../../domain/manifests';
import { BUILTIN_MANIFESTS, isBuiltinManifestId } from '../manifests/builtin';
import { createDriverFromManifest } from '../manifests/driverFactory';
import {
  TIER_LABELS,
  tierForCapabilities,
  type ControllerCapabilities,
  type DetectionInput,
  type DriverCapabilities,
  type DriverDefinition,
  type GamepadIdentity,
} from './types';

const BUILTIN_DRIVERS: readonly DriverDefinition[] = BUILTIN_MANIFESTS.map(createDriverFromManifest);

/** Built-in drivers in manifest order: u2c, dualsense, u2-wireless, universal fallback. */
export const DRIVER_REGISTRY: readonly DriverDefinition[] = BUILTIN_DRIVERS;

function fallbackDriver(drivers: readonly DriverDefinition[] = DRIVER_REGISTRY): DriverDefinition {
  return drivers.find((driver) => driver.fallback) ?? BUILTIN_DRIVERS[BUILTIN_DRIVERS.length - 1]!;
}

function customManifestDrivers(customManifests: readonly DeviceManifest[]): DriverDefinition[] {
  return customManifests
    .filter((manifest) => !isBuiltinManifestId(manifest.id))
    .map(createDriverFromManifest);
}

/** Builds the full driver list: built-in vendor drivers, custom vendor drivers, then fallback. */
export function getRegisteredDrivers(
  customManifests: readonly DeviceManifest[] = [],
): readonly DriverDefinition[] {
  const vendors = BUILTIN_DRIVERS.filter((driver) => !driver.fallback);
  const fallbacks = BUILTIN_DRIVERS.filter((driver) => driver.fallback);
  return [...vendors, ...customManifestDrivers(customManifests), ...fallbacks];
}

export function getDriverById(
  id: string,
  drivers: readonly DriverDefinition[] = DRIVER_REGISTRY,
): DriverDefinition | null {
  return drivers.find((driver) => driver.id === id) ?? null;
}

export interface WebHidRequestFilter {
  vendorId?: number;
  productId?: number;
  usagePage?: number;
  usage?: number;
}

/** WebHID picker filters for declared built-in bootloader devices only. */
export function getBootloaderRequestFilters(
  manifests: readonly DeviceManifest[] = BUILTIN_MANIFESTS,
): WebHidRequestFilter[] {
  const filters: WebHidRequestFilter[] = [];
  for (const manifest of manifests) {
    const bootloader = manifest.bootloader;
    if (!bootloader || manifest.origin !== 'builtin' || manifest.match.fallback) {
      continue;
    }
    const filter: WebHidRequestFilter = {
      vendorId: manifest.match.vendorId,
      productId: bootloader.bootloaderPid,
      usagePage: bootloader.usagePage,
    };
    if (
      !filters.some(
        (item) =>
          item.vendorId === filter.vendorId &&
          item.productId === filter.productId &&
          item.usagePage === filter.usagePage,
      )
    ) {
      filters.push(filter);
    }
  }
  return filters;
}

/**
 * WebHID picker filters from built-in and custom manifest match rules, grouped
 * by vendor, plus generic top-level gamepad and joystick collections.
 */
export function getWebHidRequestFilters(
  customManifests: readonly DeviceManifest[] = [],
): WebHidRequestFilter[] {
  const manifests = [...BUILTIN_MANIFESTS, ...customManifests];
  const vendors = new Map<number, number[] | null>();
  for (const manifest of manifests) {
    if (manifest.match.fallback) {
      continue;
    }
    const vendorId = manifest.match.vendorId;
    const pages = manifest.match.filterUsagePages ?? manifest.match.usagePages;
    if (pages && pages.length > 0) {
      const existing = vendors.get(vendorId);
      const merged = Array.isArray(existing) ? existing : [];
      for (const page of pages) {
        if (!merged.includes(page)) {
          merged.push(page);
        }
      }
      vendors.set(vendorId, merged);
    } else if (!vendors.has(vendorId)) {
      vendors.set(vendorId, null);
    }
  }
  const filters: WebHidRequestFilter[] = [];
  for (const [vendorId, pages] of vendors) {
    if (pages && pages.length > 0) {
      for (const usagePage of pages) {
        filters.push({ vendorId, usagePage });
      }
    } else {
      filters.push({ vendorId });
    }
  }
  filters.push(...getBootloaderRequestFilters());
  filters.push({ usagePage: 0x01, usage: 0x04 });
  filters.push({ usagePage: 0x01, usage: 0x05 });
  return filters;
}

/** WebHID cannot filter by product ID with zero wildcard pages in every browser version; keep Sony on vendor only. */
export const WEBHID_DUALSENSE_PRODUCT_HINT = 0x0ce6;

function driverCapabilities(driver: DriverDefinition, input: DetectionInput): DriverCapabilities {
  if (driver.capabilitiesFor) {
    try {
      return driver.capabilitiesFor(input);
    } catch {
      // Fall back to the static capabilities if per-device resolution fails.
    }
  }
  return driver.capabilities;
}

function resolveDriver(
  input: DetectionInput,
  drivers: readonly DriverDefinition[],
): DriverDefinition {
  const vendorDrivers = drivers.filter((driver) => !driver.fallback);
  for (const driver of vendorDrivers) {
    try {
      if (driver.match(input)) {
        return driver;
      }
    } catch {
      // A broken matcher must not stop detection.
    }
  }
  return fallbackDriver(drivers);
}

function inputHintFor(
  driver: DriverDefinition,
  input: DetectionInput,
  gamepad: GamepadIdentity | null | undefined,
): string | undefined {
  if (driver.inputHintFor) {
    try {
      const hint = driver.inputHintFor(input);
      if (hint) {
        return hint;
      }
    } catch {
      // Ignore a broken hint resolver.
    }
  }
  if (driver.inputHint) {
    return driver.inputHint;
  }
  if (!driver.fallback || !gamepad) {
    return undefined;
  }
  if (typeof gamepad.mapping === 'string' && gamepad.mapping !== 'standard') {
    return 'generic mapping';
  }
  return undefined;
}

/** Classifies any controller evidence into a driver and capability tier. Never throws. */
export function detectControllerCapabilities(
  input: DetectionInput = {},
  drivers: readonly DriverDefinition[] = DRIVER_REGISTRY,
): ControllerCapabilities {
  try {
    const safeInput: DetectionInput = {
      hid: input?.hid ?? null,
      gamepad: input?.gamepad ?? null,
    };
    const driver = resolveDriver(safeInput, drivers);
    const capabilities = driverCapabilities(driver, safeInput);
    const tier = tierForCapabilities(capabilities);
    const result: ControllerCapabilities = {
      driverId: driver.id,
      label: driver.label,
      tier,
      tierLabel: TIER_LABELS[tier],
      readOnlyProbes: Boolean(capabilities.readOnlyProbes),
      onboardingReady: tier === 'onboard-read-write',
    };
    const hint = inputHintFor(driver, safeInput, safeInput.gamepad);
    if (hint) {
      result.inputHint = hint;
    }
    if (capabilities.bootloaderMode) {
      result.writeReason = 'Bootloader Mode. Normal onboard writes are locked.';
    } else if (driver.writeReason && !capabilities.writeVerified) {
      result.writeReason = driver.writeReason;
    }
    return result;
  } catch {
    const fallback = fallbackDriver(DRIVER_REGISTRY);
    const tier = tierForCapabilities(fallback.capabilities);
    return {
      driverId: fallback.id,
      label: fallback.label,
      tier,
      tierLabel: TIER_LABELS[tier],
      readOnlyProbes: false,
      onboardingReady: false,
    };
  }
}

/** True when a HID device matches a registered vendor driver or is a generic gamepad. */
export function isKnownOrGenericHidDevice(
  input: DetectionInput,
  customManifests: readonly DeviceManifest[] = [],
): boolean {
  try {
    const drivers =
      customManifests.length > 0 ? getRegisteredDrivers(customManifests) : DRIVER_REGISTRY;
    const driver = resolveDriver(input, drivers);
    if (!driver.fallback) {
      return true;
    }
    // Generic top-level gamepad/joystick collection check.
    return Boolean(
      input.hid?.collections?.some(
        (collection) =>
          collection?.usagePage === 0x01 &&
          (collection.usage === 0x04 || collection.usage === 0x05),
      ),
    );
  } catch {
    return false;
  }
}

/** Extracts Gamepad API metadata without touching the device. */
export function readGamepadIdentity(gamepad: Gamepad | null | undefined): GamepadIdentity | null {
  if (!gamepad) {
    return null;
  }
  try {
    return {
      id: typeof gamepad.id === 'string' ? gamepad.id : '',
      mapping: typeof gamepad.mapping === 'string' ? gamepad.mapping : '',
      buttonsLength: gamepad.buttons?.length ?? 0,
      axesLength: gamepad.axes?.length ?? 0,
      connected: Boolean(gamepad.connected),
      timestamp: Number.isFinite(gamepad.timestamp) ? gamepad.timestamp : 0,
    };
  } catch {
    return null;
  }
}
