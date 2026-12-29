import { describe, expect, it } from 'vitest';
import { V109_FIRMWARE_BYTE, V109_IDENTIFY_REPLY_HEX } from '../../test/fixtures/v109';
import { bytesToHex, buildOutReportPayload, hexToBytes, parseIdentifyFirmware } from './codecs';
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
});
