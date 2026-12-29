import { EIGHTBITDO_VENDOR_ID, VENDOR_USAGE_PAGE } from '../protocol/reports';

export type HidAccessErrorKind = 'unsupported' | 'denied' | 'failed';

export class HidAccessError extends Error {
  readonly kind: HidAccessErrorKind;

  constructor(kind: HidAccessErrorKind, message: string) {
    super(message);
    this.name = 'HidAccessError';
    this.kind = kind;
  }
}

const UNSUPPORTED_MESSAGE =
  'WebHID is not available in this browser. Use desktop Chrome or Edge on HTTPS or localhost.';
const DENIED_MESSAGE = 'Permission to use the controller was denied. Click Connect to try again.';
const FAILED_MESSAGE =
  'The browser could not open the controller. Close other apps that use it and try again.';

/** Maps a WebHID error to a clear, user-facing error. */
export function classifyHidError(error: unknown): HidAccessError {
  if (error instanceof HidAccessError) {
    return error;
  }
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new HidAccessError('denied', DENIED_MESSAGE);
  }
  if (name === 'NotSupportedError') {
    return new HidAccessError('unsupported', UNSUPPORTED_MESSAGE);
  }
  return new HidAccessError('failed', FAILED_MESSAGE);
}

export function isWebHidSupported(): boolean {
  return typeof navigator !== 'undefined' && 'hid' in navigator;
}

export async function requestSupportedDevices(): Promise<HIDDevice[]> {
  if (!navigator.hid) {
    throw new HidAccessError('unsupported', UNSUPPORTED_MESSAGE);
  }
  try {
    return await navigator.hid.requestDevice({
      filters: [{ vendorId: EIGHTBITDO_VENDOR_ID, usagePage: VENDOR_USAGE_PAGE }],
    });
  } catch (error) {
    throw classifyHidError(error);
  }
}

export async function getKnownDevices(): Promise<HIDDevice[]> {
  if (!navigator.hid) {
    return [];
  }
  return navigator.hid.getDevices();
}

/** Reads the usage pages from a device's collections, including nested ones. */
export function readUsagePages(collections: readonly HIDCollectionInfo[]): number[] {
  const pages = new Set<number>();
  const visit = (collection: HIDCollectionInfo) => {
    pages.add(collection.usagePage);
    for (const child of collection.children ?? []) {
      visit(child);
    }
  };
  for (const collection of collections ?? []) {
    visit(collection);
  }
  return [...pages].sort((a, b) => a - b);
}

/** True when a device is an 8BitDo device with the vendor usage page. */
export function isSupportedController(device: {
  vendorId: number;
  collections?: readonly HIDCollectionInfo[];
}): boolean {
  if (device.vendorId !== EIGHTBITDO_VENDOR_ID) {
    return false;
  }
  return readUsagePages(device.collections ?? []).includes(VENDOR_USAGE_PAGE);
}
