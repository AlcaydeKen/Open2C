import { EIGHTBITDO_VENDOR_ID } from '../protocol/reports';

export function isWebHidSupported(): boolean {
  return typeof navigator !== 'undefined' && 'hid' in navigator;
}

export async function requestSupportedDevices(): Promise<HIDDevice[]> {
  if (!navigator.hid) {
    throw new Error('WebHID is not available in this browser.');
  }
  return navigator.hid.requestDevice({
    filters: [{ vendorId: EIGHTBITDO_VENDOR_ID }],
  });
}

export async function getKnownDevices(): Promise<HIDDevice[]> {
  if (!navigator.hid) {
    return [];
  }
  return navigator.hid.getDevices();
}
