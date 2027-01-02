/** Pure types and helpers for the plug-in controller driver registry. No React or DOM APIs. */

export type CapabilityTier =
  | 'onboard-read-write'
  | 'vendor-read-only'
  | 'universal-gamepad'
  | 'bootloader';

export const TIER_LABELS: Record<CapabilityTier, string> = {
  'onboard-read-write': 'Onboard Read/Write',
  'vendor-read-only': 'Vendor Read-Only Telemetry',
  'universal-gamepad': 'Universal Gamepad Fallback',
  bootloader: 'Bootloader Mode',
};

export interface HidCollectionLike {
  usagePage?: number;
  usage?: number;
  children?: readonly HidCollectionLike[];
}

export interface HidIdentity {
  vendorId?: number;
  productId?: number;
  productName?: string;
  usagePages?: readonly number[];
  collections?: readonly HidCollectionLike[] | null;
  reportMap?: ArrayBuffer | ArrayBufferView | null;
}

export interface GamepadIdentity {
  id?: string;
  mapping?: string;
  buttonsLength?: number;
  axesLength?: number;
  connected?: boolean;
  timestamp?: number;
}

export interface DetectionInput {
  hid?: HidIdentity | null;
  gamepad?: GamepadIdentity | null;
}

export interface DriverCapabilities {
  /** A read channel is proven for this controller and firmware. */
  readVerified: boolean;
  /** A host write channel is proven. v1.2 ships no driver with a verified write channel. */
  writeVerified: boolean;
  /** The driver has approved read-only probes. Only 8bitdo-u2c sets this in v1.2. */
  readOnlyProbes: boolean;
  /** The driver can read vendor telemetry beyond live input. */
  telemetry: boolean;
  /** True when the device is in its declared bootloader mode. All writes stay locked. */
  bootloaderMode?: boolean;
}

export interface DriverDefinition {
  id: string;
  label: string;
  /** True for the generic Gamepad API fallback driver. There is at most one. */
  fallback?: boolean;
  match(input: DetectionInput): boolean;
  capabilities: DriverCapabilities;
  /** Optional per-device capability resolution (for drivers whose telemetry depends on report maps). */
  capabilitiesFor?: (input: DetectionInput) => DriverCapabilities;
  /** Optional input-mapping note, e.g. for best-effort non-standard mappings. */
  inputHint?: string;
  /** Optional per-device input hint. */
  inputHintFor?: (input: DetectionInput) => string | undefined;
  /** Human-readable report or field names exposed by the driver. */
  telemetryReports?: readonly string[];
  /** Volatile preview outputs. These are never stored and never classified as onboard writes. */
  previewOutputs?: readonly string[];
  /** Allowlisted onboard write fields. Present only when a driver supports onboard writes. */
  onboardWrites?: readonly string[];
  /** Why writes are not ready for this driver. */
  writeReason?: string;
}

export interface ControllerCapabilities {
  driverId: string;
  label: string;
  tier: CapabilityTier;
  tierLabel: string;
  readOnlyProbes: boolean;
  onboardingReady: boolean;
  /** Optional input mapping note ("generic mapping" for non-standard gamepads). */
  inputHint?: string;
  /** Optional reason shown when onboard writes are not enabled. */
  writeReason?: string;
}

/** Resolves the capability tier from verified driver capabilities. */
export function tierForCapabilities(capabilities: DriverCapabilities): CapabilityTier {
  if (capabilities.bootloaderMode) {
    return 'bootloader';
  }
  if (capabilities.readVerified && capabilities.writeVerified) {
    return 'onboard-read-write';
  }
  if (capabilities.readVerified || capabilities.readOnlyProbes || capabilities.telemetry) {
    return 'vendor-read-only';
  }
  return 'universal-gamepad';
}

/** Collects usage pages from explicit pages and nested HID collections. */
export function collectHidUsagePages(identity: HidIdentity | null | undefined): number[] {
  if (!identity) {
    return [];
  }
  const pages = new Set<number>();
  for (const page of identity.usagePages ?? []) {
    if (Number.isFinite(page)) {
      pages.add(page);
    }
  }
  const visit = (collection: HidCollectionLike | null | undefined) => {
    if (!collection || typeof collection !== 'object') {
      return;
    }
    if (Number.isFinite(collection.usagePage)) {
      pages.add(collection.usagePage as number);
    }
    for (const child of collection.children ?? []) {
      visit(child);
    }
  };
  for (const collection of identity.collections ?? []) {
    visit(collection);
  }
  return [...pages].sort((left, right) => left - right);
}

function reportMapBytes(reportMap: HidIdentity['reportMap']): Uint8Array | null {
  if (!reportMap) {
    return null;
  }
  if (reportMap instanceof ArrayBuffer) {
    return new Uint8Array(reportMap);
  }
  if (ArrayBuffer.isView(reportMap)) {
    return new Uint8Array(reportMap.buffer, reportMap.byteOffset, reportMap.byteLength);
  }
  return null;
}

/** Scans a HID report descriptor for a Usage Page item (0x06, page low, page high). */
export function reportMapHasUsagePage(
  reportMap: HidIdentity['reportMap'],
  usagePage: number,
): boolean {
  const bytes = reportMapBytes(reportMap);
  if (!bytes) {
    return false;
  }
  const low = usagePage & 0xff;
  const high = (usagePage >> 8) & 0xff;
  for (let index = 0; index + 2 < bytes.length; index += 1) {
    if (bytes[index] === 0x06 && bytes[index + 1] === low && bytes[index + 2] === high) {
      return true;
    }
  }
  return false;
}

/** True when the descriptor collections or report map include the usage page. */
export function hasHidUsagePage(identity: HidIdentity | null | undefined, usagePage: number) {
  if (!identity) {
    return false;
  }
  if (collectHidUsagePages(identity).includes(usagePage)) {
    return true;
  }
  const hasCollections = (identity.collections?.length ?? 0) > 0;
  if (!hasCollections && reportMapHasUsagePage(identity.reportMap, usagePage)) {
    return true;
  }
  return false;
}

/** Scans a HID report descriptor for a Report ID item (0x85, id). */
export function reportMapHasReportId(reportMap: HidIdentity['reportMap'], reportId: number): boolean {
  const bytes = reportMapBytes(reportMap);
  if (!bytes) {
    return false;
  }
  for (let index = 0; index + 1 < bytes.length; index += 1) {
    if (bytes[index] === 0x85 && bytes[index + 1] === (reportId & 0xff)) {
      return true;
    }
  }
  return false;
}

/** True when a top-level HID collection is a generic gamepad or joystick. */
export function isGenericGamepadHid(identity: HidIdentity | null | undefined): boolean {
  if (!identity) {
    return false;
  }
  for (const collection of identity.collections ?? []) {
    if (
      collection?.usagePage === 0x01 &&
      (collection.usage === 0x04 || collection.usage === 0x05)
    ) {
      return true;
    }
  }
  return false;
}
