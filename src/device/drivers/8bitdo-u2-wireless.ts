import { EIGHTBITDO_VENDOR_ID } from '../protocol/reports';
import { hasHidUsagePage, type DriverDefinition, type HidIdentity } from './types';

export const U2_WIRELESS_DRIVER_ID = '8bitdo-u2-wireless';
export const U2_WIRELESS_VENDOR_ID = EIGHTBITDO_VENDOR_ID;
export const U2_WIRELESS_PRODUCT_ID_6012 = 0x6012;
export const U2_WIRELESS_PRODUCT_IDS = [0x6012, 0x310b, 0x6013] as const;
export const U2_WIRED_PRODUCT_ID = 0x310b;
export const U2_DONGLE_PRODUCT_ID = 0x6013;
export const U2_WIRED_CONFIG_PAGE = 0xff7a;
export const U2_DONGLE_CONFIG_PAGE = 0xffa0;

/**
 * G1/G2 gate: a persistent write is enabled only after hardware verification
 * confirms the config endpoint, firmware, and descriptor digest. Mocks and unit
 * tests never set this to true.
 */
export function isUltimate2WriteVerified(): boolean {
  return false;
}

/** Returns the config usage page only for the documented wired/dongle identities. */
export function ultimate2ConfigPage(hid: HidIdentity | null | undefined): number | null {
  if (!hid) {
    return null;
  }
  if (hid.productId === U2_WIRED_PRODUCT_ID && hasHidUsagePage(hid, U2_WIRED_CONFIG_PAGE)) {
    return U2_WIRED_CONFIG_PAGE;
  }
  if (hid.productId === U2_DONGLE_PRODUCT_ID && hasHidUsagePage(hid, U2_DONGLE_CONFIG_PAGE)) {
    return U2_DONGLE_CONFIG_PAGE;
  }
  return null;
}

export function ultimate2WriteReason(hid: HidIdentity | null | undefined): string {
  if (hid?.productId === 0x6012) {
    return '2dc8:6012 is the DInput identity with no proven config channel. Connect wired 2dc8:310b or the 2dc8:6013 dongle for config access.';
  }
  if (!ultimate2ConfigPage(hid)) {
    return 'No documented config endpoint is exposed on this interface. Onboard writes need usage page 0xFF7A (wired) or 0xFFA0 (dongle).';
  }
  return 'Onboard writes are disabled until hardware verification gates G1 and G2 pass for this firmware and descriptor.';
}

/**
 * 8BitDo Ultimate 2 Wireless (`2dc8:6012`, `2dc8:310b`, `2dc8:6013`).
 * Evidence-based tier: writes only after G1/G2 verify a writable config channel.
 */
export const eightBitDoU2WirelessDriver: DriverDefinition = {
  id: U2_WIRELESS_DRIVER_ID,
  label: '8BitDo Ultimate 2 Wireless',
  match({ hid }) {
    if (!hid) {
      return false;
    }
    if (hid.vendorId !== U2_WIRELESS_VENDOR_ID) {
      return false;
    }
    return U2_WIRELESS_PRODUCT_IDS.includes(hid.productId as (typeof U2_WIRELESS_PRODUCT_IDS)[number]);
  },
  capabilities: {
    readVerified: false,
    writeVerified: false,
    readOnlyProbes: false,
    telemetry: false,
  },
  capabilitiesFor({ hid }) {
    const configPage = ultimate2ConfigPage(hid);
    const readVerified = configPage !== null;
    const writeVerified = readVerified && isUltimate2WriteVerified();
    return {
      readVerified,
      writeVerified,
      readOnlyProbes: false,
      telemetry: readVerified,
    };
  },
  inputHintFor({ hid }) {
    if (hid?.productId === 0x6012) {
      return 'No verified config channel on 2dc8:6012. Live input uses the Gamepad API.';
    }
    return undefined;
  },
  telemetryReports: [
    'Vendor output 0x81 / input 0x02: device info and 1592-byte config record read',
    'Trigger ranges at 176 + 8s (0-255), 3 profile slots',
  ],
  previewOutputs: [],
  onboardWrites: [
    'Profile name (16 chars, UTF-16BE)',
    'Trigger ranges: left/right start/end (0-255)',
    'Compiled macro payloads (allowlisted button steps)',
  ],
  writeReason: 'Onboard writes require hardware verification gates G1 and G2.',
};
