import { REPORT_PAYLOAD_LENGTH } from './reports';

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/\s+/g, '');
  if (clean.length % 2 !== 0) {
    throw new Error('Hex string must have an even number of digits.');
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    const value = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
    if (Number.isNaN(value)) {
      throw new Error('Hex string contains a non-hex character.');
    }
    bytes[index] = value;
  }
  return bytes;
}

export function buildOutReportPayload(command: Uint8Array): Uint8Array<ArrayBuffer> {
  if (command.length > REPORT_PAYLOAD_LENGTH) {
    throw new Error(`Command is longer than ${REPORT_PAYLOAD_LENGTH} bytes.`);
  }
  const payload = new Uint8Array(REPORT_PAYLOAD_LENGTH);
  payload.set(command, 0);
  return payload;
}

/** Firmware byte (0x6d on v1.09) is the second byte of the identify reply. */
export function parseIdentifyFirmware(reply: Uint8Array): number | null {
  return reply.length >= 2 ? reply[1] : null;
}
