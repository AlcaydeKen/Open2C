import type { MockHidDeviceOptions } from '../mockHid';

/** Captured on wired USB, 2026-12-29. See docs/specs/01-protocol.md. */
export const V109_VENDOR_ID = 0x2dc8;
export const V109_PRODUCT_ID = 0x310a;
export const V109_USAGE_PAGE = 0xff7a;
export const V109_FIRMWARE_BYTE = 0x6d;
export const V109_FIRMWARE_LABEL = 'v1.09';
export const V109_PRODUCT_NAME = '8BitDo Ultimate 2C';

export const V109_IDENTIFY_REQUEST_HEX = '81 05 00 21 01';
export const V109_IDENTIFY_REPLY_HEX = '22 6d 00 00 00 1b 30 01';
export const V109_IDENTIFY_REPLY_BYTES = Uint8Array.from([0x22, 0x6d, 0x00, 0x00, 0x00, 0x1b, 0x30, 0x01]);

export const V109_C1_REQUEST_HEX = '81 05 c1 00';
export const V109_C1_REPLY_PREFIX_HEX = '05 00 00 c1 00';
export const V109_C1_REPLY_SUFFIX_HEX = '08 34 84 00 f0 33 84 00 00 10';
// The middle bytes of the c1 reply were not saved in the capture log. Tests use zero placeholders.
export const V109_C1_REPLY_BYTES = Uint8Array.from([
  0x05, 0x00, 0x00, 0xc1, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0x34, 0x84, 0x00, 0xf0, 0x33,
  0x84, 0x00, 0x00, 0x10,
]);

export const V109_IDENTIFY_REPLY = { reportId: 0x02, bytes: V109_IDENTIFY_REPLY_BYTES };
export const V109_C1_REPLY = { reportId: 0x02, bytes: V109_C1_REPLY_BYTES };
/** Reply queue for a healthy v1.09 device: identify first, then c1. */
export const V109_REPLIES = [V109_IDENTIFY_REPLY, V109_C1_REPLY];

export const V109_MOCK_DEVICE: MockHidDeviceOptions = {
  vendorId: V109_VENDOR_ID,
  productId: V109_PRODUCT_ID,
  productName: V109_PRODUCT_NAME,
};
