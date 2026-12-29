/** Captured on wired USB, 2026-12-29. See docs/specs/01-protocol.md. */
export const V109_VENDOR_ID = 0x2dc8;
export const V109_PRODUCT_ID = 0x310a;
export const V109_USAGE_PAGE = 0xff7a;
export const V109_FIRMWARE_BYTE = 0x6d;

export const V109_IDENTIFY_REQUEST_HEX = '81 05 00 21 01';
export const V109_IDENTIFY_REPLY_HEX = '22 6d 00 00 00 1b 30 01';

export const V109_C1_REQUEST_HEX = '81 05 c1 00';
export const V109_C1_REPLY_PREFIX_HEX = '05 00 00 c1 00';
export const V109_C1_REPLY_SUFFIX_HEX = '08 34 84 00 f0 33 84 00 00 10';
// The middle bytes of the c1 reply were not saved in the capture log.
