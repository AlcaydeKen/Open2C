import { EIGHTBITDO_VENDOR_ID, VENDOR_USAGE_PAGE } from '../protocol/reports';
import { hasHidUsagePage, type DriverDefinition } from './types';

export const U2C_DRIVER_ID = '8bitdo-u2c';
export const U2C_VENDOR_ID = EIGHTBITDO_VENDOR_ID;
export const U2C_PRODUCT_ID = 0x310a;
export const U2C_USAGE_PAGE = VENDOR_USAGE_PAGE;

/**
 * 8BitDo Ultimate 2C (wired `2dc8:310a`, vendor usage page 0xff7a).
 * Stock v1.09 has no host write channel, so it is read-only telemetry.
 */
export const eightBitDoU2CDriver: DriverDefinition = {
  id: U2C_DRIVER_ID,
  label: '8BitDo Ultimate 2C',
  match({ hid }) {
    if (!hid) {
      return false;
    }
    if (hid.vendorId !== U2C_VENDOR_ID || hid.productId !== U2C_PRODUCT_ID) {
      return false;
    }
    return hasHidUsagePage(hid, U2C_USAGE_PAGE);
  },
  capabilities: {
    readVerified: true,
    writeVerified: false,
    readOnlyProbes: true,
    telemetry: true,
  },
  inputHint: undefined,
};
