import { EIGHTBITDO_VENDOR_ID, VENDOR_USAGE_PAGE } from '../protocol/reports';
import { eightBitDoU2CDriver } from './8bitdo-u2c';
import {
  U2_DONGLE_CONFIG_PAGE,
  eightBitDoU2WirelessDriver,
} from './8bitdo-u2-wireless';
import { DUALSENSE_PRODUCT_ID, SONY_VENDOR_ID, sonyDualSenseDriver } from './sony-dualsense';
import {
  TIER_LABELS,
  tierForCapabilities,
  type ControllerCapabilities,
  type DetectionInput,
  type DriverCapabilities,
  type DriverDefinition,
  type GamepadIdentity,
} from './types';
import { universalGamepadDriver } from './universal-gamepad';

export const DRIVER_REGISTRY: readonly DriverDefinition[] = [
  eightBitDoU2CDriver,
  sonyDualSenseDriver,
  eightBitDoU2WirelessDriver,
  universalGamepadDriver,
];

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

/**
 * WebHID picker filters: the registered driver filter plus generic top-level
 * gamepad and joystick collections. WebHID has no wildcard for vendor pages, so
 * other controllers still work through the Gamepad API fallback.
 */
export function getWebHidRequestFilters(): WebHidRequestFilter[] {
  return [
    { vendorId: EIGHTBITDO_VENDOR_ID, usagePage: VENDOR_USAGE_PAGE },
    { vendorId: EIGHTBITDO_VENDOR_ID, usagePage: U2_DONGLE_CONFIG_PAGE },
    { vendorId: SONY_VENDOR_ID },
    { usagePage: 0x01, usage: 0x04 },
    { usagePage: 0x01, usage: 0x05 },
  ];
}

/** WebHID cannot filter by product ID with zero wildcard pages in every browser version; keep Sony on vendor only. */
export const WEBHID_DUALSENSE_PRODUCT_HINT = DUALSENSE_PRODUCT_ID;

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
  return (
    drivers.find((driver) => driver.fallback || driver.id === universalGamepadDriver.id) ??
    universalGamepadDriver
  );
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
    if (driver.writeReason && !capabilities.writeVerified) {
      result.writeReason = driver.writeReason;
    }
    return result;
  } catch {
    const tier = tierForCapabilities(universalGamepadDriver.capabilities);
    return {
      driverId: universalGamepadDriver.id,
      label: universalGamepadDriver.label,
      tier,
      tierLabel: TIER_LABELS[tier],
      readOnlyProbes: false,
      onboardingReady: false,
    };
  }
}

/** True when a HID device matches a registered vendor driver or is a generic gamepad. */
export function isKnownOrGenericHidDevice(input: DetectionInput): boolean {
  try {
    const driver = resolveDriver(input, DRIVER_REGISTRY);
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
