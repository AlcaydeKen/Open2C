/** Protocol constants recorded from the Phase 0 capture. See docs/specs/01-protocol.md. */
export const EIGHTBITDO_VENDOR_ID = 0x2dc8;
export const VENDOR_USAGE_PAGE = 0xff7a;
export const VENDOR_OUT_REPORT_ID = 0x81;
export const VENDOR_IN_REPORT_ID = 0x02;
export const REPORT_PAYLOAD_LENGTH = 63;

/** Read-only identify probe: 81 05 00 21 01 (report ID 0x81 is sent separately). */
export const IDENTIFY_COMMAND: Uint8Array = Uint8Array.from([0x05, 0x00, 0x21, 0x01]);

/** Read-only c1 probe: 81 05 c1 00 (report ID 0x81 is sent separately). */
export const C1_COMMAND: Uint8Array = Uint8Array.from([0x05, 0xc1, 0x00]);
