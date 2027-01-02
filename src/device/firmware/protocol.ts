/**
 * 8BitDo Ultimate 2C USB HID bootloader codec (2DC8:3208, usage page 0x008C).
 * Pure TypeScript. Packet framing, CRC-16/MODBUS, and strict reply validation.
 */

import {
  APPLICATION_SIZE,
  MAX_CHUNK_BYTES,
  SECTOR_SIZE,
  validateErase,
  validateProgram,
  validateRead,
} from './firewall';

export const BOOTLOADER_VENDOR_ID = 0x2dc8;
export const BOOTLOADER_PRODUCT_ID = 0x3208;
export const BOOTLOADER_USAGE_PAGE = 0x008c;
export const NORMAL_VENDOR_ID = 0x2dc8;
export const NORMAL_PRODUCT_ID = 0x310a;
export const NORMAL_USAGE_PAGE = 0xff7a;

export const CONTROLLER_BOOTLOADER_IDENTITY = 0x301b;
export const DONGLE_BOOTLOADER_IDENTITY = 0x301c;

export const BOOTLOADER_REPORT_ID = 0;
export const BOOTLOADER_PACKET_LENGTH = 64;
export const BOOTLOADER_HEADER_LENGTH = 17;
export const BOOTLOADER_REPLY_HEADER_LENGTH = 18;
export const BOOTLOADER_FRAME_MARKER = 0x05;
export const BOOTLOADER_STATUS_MARKER = 0x00;
export const BOOTLOADER_MAX_DATA_BYTES = MAX_CHUNK_BYTES;

export const BOOTLOADER_CMD_PROGRAM = 0x0003;
export const BOOTLOADER_CMD_ERASE = 0x0004;
export const BOOTLOADER_CMD_READ = 0x0005;
export const BOOTLOADER_CMD_RESET = 0x0007;
export const BOOTLOADER_CMD_IDENTITY = 0x0008;

export const IDENTITY_REQUEST_COUNT = 4;
export const IDENTITY_REPLY_COUNT = 2;
export const PROGRAM_TOTAL = APPLICATION_SIZE;

export function crc16Modbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (let index = 0; index < data.length; index += 1) {
    crc ^= data[index];
    for (let bit = 0; bit < 8; bit += 1) {
      if (crc & 0x0001) {
        crc = (crc >>> 1) ^ 0xa001;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return crc & 0xffff;
}

function writeU16LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8)) & 0xffff;
}

function writeU32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export interface BootloaderRequestOptions {
  command: number;
  count?: number;
  total?: number;
  address?: number;
  data?: Uint8Array;
}

export interface BootloaderRequestExpectation {
  command: number;
  count: number;
  total: number;
  address: number;
}

/** Builds a 64-byte unnumbered report: marker 0x05, command, count, CRC, total, address, data. */
export function buildBootloaderRequest(options: BootloaderRequestOptions): Uint8Array {
  const data = options.data ?? new Uint8Array(0);
  if (data.length > BOOTLOADER_MAX_DATA_BYTES) {
    throw new Error(`Bootloader request data is longer than ${BOOTLOADER_MAX_DATA_BYTES} bytes.`);
  }
  const count = options.count ?? data.length;
  if (!Number.isInteger(count) || count < 0 || count > BOOTLOADER_MAX_DATA_BYTES) {
    throw new Error(`Bootloader request count must be between 0 and ${BOOTLOADER_MAX_DATA_BYTES}.`);
  }
  if (data.length > count) {
    throw new Error('Bootloader request data is longer than its count field.');
  }
  const packet = new Uint8Array(BOOTLOADER_PACKET_LENGTH);
  packet[0] = BOOTLOADER_FRAME_MARKER;
  writeU16LE(packet, 1, options.command);
  // Bytes 3..4 stay reserved zero.
  writeU16LE(packet, 5, count);
  writeU16LE(packet, 7, data.length > 0 ? crc16Modbus(data) : 0);
  writeU32LE(packet, 9, options.total ?? 0);
  writeU32LE(packet, 13, options.address ?? 0);
  packet.set(data, BOOTLOADER_HEADER_LENGTH);
  // Byte 63 stays zero.
  return packet;
}

export function buildIdentityRequest(): Uint8Array {
  return buildBootloaderRequest({
    command: BOOTLOADER_CMD_IDENTITY,
    count: IDENTITY_REQUEST_COUNT,
    total: IDENTITY_REQUEST_COUNT,
    address: 0,
  });
}

export function buildReadRequest(address: number, count: number): Uint8Array {
  validateRead(address, count);
  return buildBootloaderRequest({
    command: BOOTLOADER_CMD_READ,
    count,
    total: count,
    address,
  });
}

export function buildEraseRequest(address: number, total: number = SECTOR_SIZE): Uint8Array {
  validateErase(address, total);
  return buildBootloaderRequest({
    command: BOOTLOADER_CMD_ERASE,
    count: 0,
    total,
    address,
  });
}

export function buildProgramRequest(address: number, data: Uint8Array): Uint8Array {
  validateProgram(address, data.length);
  return buildBootloaderRequest({
    command: BOOTLOADER_CMD_PROGRAM,
    count: data.length,
    total: PROGRAM_TOTAL,
    address,
    data,
  });
}

export function buildResetRequest(): Uint8Array {
  return buildBootloaderRequest({
    command: BOOTLOADER_CMD_RESET,
    count: 0,
    total: 0,
    address: 0,
  });
}

export interface BootloaderReply {
  marker: number;
  frame: number;
  status: number;
  command: number;
  count: number;
  total: number;
  address: number;
  data: Uint8Array;
}

/** Parses a 64-byte unnumbered reply. Returns null for non-frame or truncated replies. */
export function parseBootloaderReply(bytes: Uint8Array): BootloaderReply | null {
  if (!bytes || bytes.length < BOOTLOADER_REPLY_HEADER_LENGTH) {
    return null;
  }
  if (bytes[1] !== BOOTLOADER_FRAME_MARKER) {
    return null;
  }
  const count = readU16LE(bytes, 6);
  if (count > BOOTLOADER_MAX_DATA_BYTES) {
    return null;
  }
  if (BOOTLOADER_REPLY_HEADER_LENGTH + count > bytes.length) {
    return null;
  }
  const data = Uint8Array.from(
    bytes.slice(BOOTLOADER_REPLY_HEADER_LENGTH, BOOTLOADER_REPLY_HEADER_LENGTH + count),
  );
  return {
    marker: bytes[0],
    frame: bytes[1],
    status: readU16LE(bytes, 2),
    command: readU16LE(bytes, 4),
    count,
    total: readU32LE(bytes, 10),
    address: readU32LE(bytes, 14),
    data,
  };
}

export type BootloaderReplyCheck = { ok: true } | { ok: false; reason: string };

/** Strictly matches a reply to the request that is in flight. */
export function validateBootloaderReply(
  reply: BootloaderReply,
  request: BootloaderRequestExpectation,
): BootloaderReplyCheck {
  if (reply.marker !== BOOTLOADER_STATUS_MARKER) {
    return {
      ok: false,
      reason: `Bootloader reply status marker 0x${reply.marker.toString(16)} is not 0x00.`,
    };
  }
  if (reply.frame !== BOOTLOADER_FRAME_MARKER) {
    return { ok: false, reason: 'Bootloader reply frame marker is not 0x05.' };
  }
  if (reply.command !== request.command) {
    return { ok: false, reason: 'Bootloader reply command does not match the request.' };
  }
  if (reply.address !== request.address) {
    return { ok: false, reason: 'Bootloader reply address does not match the request.' };
  }
  if (reply.status !== 0) {
    return {
      ok: false,
      reason: `Bootloader reported status 0x${reply.status.toString(16)} for command ${request.command}.`,
    };
  }
  if (request.command === BOOTLOADER_CMD_ERASE) {
    // Erase ACK clears count and total to zero.
    if (reply.count !== 0 || reply.total !== 0) {
      return { ok: false, reason: 'Erase ACK count and total must be zero.' };
    }
    return { ok: true };
  }
  if (request.command === BOOTLOADER_CMD_IDENTITY) {
    if (
      reply.count !== IDENTITY_REPLY_COUNT ||
      reply.total !== IDENTITY_REPLY_COUNT ||
      reply.data.length !== IDENTITY_REPLY_COUNT
    ) {
      return { ok: false, reason: 'Identity reply must carry a 2-byte identity value.' };
    }
    return { ok: true };
  }
  if (
    request.command === BOOTLOADER_CMD_READ ||
    request.command === BOOTLOADER_CMD_PROGRAM
  ) {
    if (reply.count !== request.count) {
      return { ok: false, reason: 'Bootloader reply count does not match the request.' };
    }
    if (reply.total !== request.total) {
      return { ok: false, reason: 'Bootloader reply total does not match the request.' };
    }
    return { ok: true };
  }
  if (request.command === BOOTLOADER_CMD_RESET) {
    return { ok: true };
  }
  return { ok: false, reason: `Unknown bootloader command ${request.command}.` };
}

export function readIdentityValue(reply: BootloaderReply): number {
  if (reply.data.length < 2) {
    return -1;
  }
  return readU16LE(reply.data, 0);
}
