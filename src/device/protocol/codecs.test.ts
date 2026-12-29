import { describe, expect, it } from 'vitest';
import {
  V109_C1_REPLY_BYTES,
  V109_FIRMWARE_BYTE,
  V109_FIRMWARE_LABEL,
  V109_IDENTIFY_REPLY_HEX,
} from '../../test/fixtures/v109';
import {
  bytesToHex,
  buildOutReportPayload,
  formatFirmware,
  hexToBytes,
  isC1Reply,
  parseIdentifyFirmware,
} from './codecs';
import { REPORT_PAYLOAD_LENGTH } from './reports';

describe('protocol codecs', () => {
  it('round-trips hex strings', () => {
    expect(bytesToHex(hexToBytes(V109_IDENTIFY_REPLY_HEX))).toBe(V109_IDENTIFY_REPLY_HEX);
  });

  it('rejects invalid hex strings', () => {
    expect(() => hexToBytes('abc')).toThrow('even number');
    expect(() => hexToBytes('zz')).toThrow('non-hex');
  });

  it('zero-pads a command to the report payload length', () => {
    const payload = buildOutReportPayload(hexToBytes('05 00 21 01'));

    expect(payload).toHaveLength(REPORT_PAYLOAD_LENGTH);
    expect(Array.from(payload.slice(0, 4))).toEqual([0x05, 0x00, 0x21, 0x01]);
    expect(payload.slice(4).every((byte) => byte === 0)).toBe(true);
  });

  it('rejects a command that is too long', () => {
    expect(() => buildOutReportPayload(new Uint8Array(REPORT_PAYLOAD_LENGTH + 1))).toThrow(
      'longer than',
    );
  });

  it('reads the firmware byte from the captured v1.09 identify reply', () => {
    expect(parseIdentifyFirmware(hexToBytes(V109_IDENTIFY_REPLY_HEX))).toBe(V109_FIRMWARE_BYTE);
    expect(parseIdentifyFirmware(Uint8Array.from([0x22]))).toBeNull();
  });

  it('formats the firmware byte as a version label', () => {
    expect(formatFirmware(V109_FIRMWARE_BYTE)).toBe(V109_FIRMWARE_LABEL);
    expect(formatFirmware(0x6e)).toBe('v1.10');
    expect(formatFirmware(0x00)).toBe('v0.00');
  });

  it('checks the known c1 reply echo prefix and suffix', () => {
    expect(isC1Reply(V109_C1_REPLY_BYTES)).toBe(true);
    expect(isC1Reply(V109_C1_REPLY_BYTES.slice(0, 19))).toBe(false);
    expect(isC1Reply(Uint8Array.from([0x05, 0x00, 0x00, 0xc1, 0x00, ...V109_C1_REPLY_BYTES.slice(5)]))).toBe(true);
    const wrongPrefix = Uint8Array.from(V109_C1_REPLY_BYTES);
    wrongPrefix[3] = 0x00;
    expect(isC1Reply(wrongPrefix)).toBe(false);
    const wrongSuffix = Uint8Array.from(V109_C1_REPLY_BYTES);
    wrongSuffix[wrongSuffix.length - 1] = 0xff;
    expect(isC1Reply(wrongSuffix)).toBe(false);
  });
});
