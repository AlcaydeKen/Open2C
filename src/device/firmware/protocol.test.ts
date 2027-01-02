import { describe, expect, it } from 'vitest';
import {
  BOOTLOADER_CMD_ERASE,
  BOOTLOADER_CMD_IDENTITY,
  BOOTLOADER_CMD_PROGRAM,
  BOOTLOADER_CMD_READ,
  BOOTLOADER_CMD_RESET,
  BOOTLOADER_PACKET_LENGTH,
  CONTROLLER_BOOTLOADER_IDENTITY,
  DONGLE_BOOTLOADER_IDENTITY,
  PROGRAM_TOTAL,
  buildEraseRequest,
  buildIdentityRequest,
  buildProgramRequest,
  buildReadRequest,
  buildResetRequest,
  crc16Modbus,
  parseBootloaderReply,
  readIdentityValue,
  validateBootloaderReply,
  type BootloaderReply,
  type BootloaderRequestExpectation,
} from './protocol';

function makeReply(options: {
  marker?: number;
  frame?: number;
  status?: number;
  command: number;
  count?: number;
  total?: number;
  address?: number;
  data?: number[];
}): Uint8Array {
  const data = options.data ?? [];
  const count = options.count ?? data.length;
  const bytes = new Uint8Array(BOOTLOADER_PACKET_LENGTH);
  bytes[0] = options.marker ?? 0;
  bytes[1] = options.frame ?? 5;
  const status = options.status ?? 0;
  bytes[2] = status & 0xff;
  bytes[3] = (status >>> 8) & 0xff;
  bytes[4] = options.command & 0xff;
  bytes[5] = (options.command >>> 8) & 0xff;
  bytes[6] = count & 0xff;
  bytes[7] = (count >>> 8) & 0xff;
  const total = options.total ?? 0;
  bytes[10] = total & 0xff;
  bytes[11] = (total >>> 8) & 0xff;
  bytes[12] = (total >>> 16) & 0xff;
  bytes[13] = (total >>> 24) & 0xff;
  const address = options.address ?? 0;
  bytes[14] = address & 0xff;
  bytes[15] = (address >>> 8) & 0xff;
  bytes[16] = (address >>> 16) & 0xff;
  bytes[17] = (address >>> 24) & 0xff;
  data.forEach((byte, index) => {
    bytes[18 + index] = byte;
  });
  return bytes;
}

const READ_EXPECTATION: BootloaderRequestExpectation = {
  command: BOOTLOADER_CMD_READ,
  count: 4,
  total: 4,
  address: 0x6000,
};

describe('bootloader protocol codecs', () => {
  it('matches the CRC-16/MODBUS check value 0x4B37', () => {
    const data = new TextEncoder().encode('123456789');
    expect(crc16Modbus(data)).toBe(0x4b37);
  });

  it('builds the identity request layout', () => {
    const packet = buildIdentityRequest();
    expect(packet).toHaveLength(64);
    expect(packet[0]).toBe(0x05);
    expect(packet[1]).toBe(0x08);
    expect(packet[2]).toBe(0x00);
    expect(packet[5]).toBe(4);
    expect(packet[6]).toBe(0);
    expect(packet[7]).toBe(0);
    expect(packet[8]).toBe(0);
    expect(packet[9]).toBe(4);
    expect(packet[10]).toBe(0);
  });

  it('builds the exact erase packet example for sector 0x6000', () => {
    const packet = buildEraseRequest(0x6000);
    expect(Array.from(packet.slice(0, 17))).toEqual([
      0x05, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00,
      0x60, 0x00, 0x00,
    ]);
    expect(packet).toHaveLength(64);
    expect(Array.from(packet.slice(17)).every((byte) => byte === 0)).toBe(true);
  });

  it('builds program chunks with CRC-16/MODBUS and total 0x13000', () => {
    const data = Uint8Array.from([1, 2, 3, 4]);
    const packet = buildProgramRequest(0x6000, data);
    expect(packet[1]).toBe(BOOTLOADER_CMD_PROGRAM);
    expect(packet[5]).toBe(4);
    const crc = crc16Modbus(data);
    expect(packet[7] | (packet[8] << 8)).toBe(crc);
    expect(
      packet[9] | (packet[10] << 8) | (packet[11] << 16) | (packet[12] << 24),
    ).toBe(PROGRAM_TOTAL);
    expect(Array.from(packet.slice(17, 21))).toEqual([1, 2, 3, 4]);
  });

  it('rejects program chunks over 46 bytes or crossing a page boundary', () => {
    expect(() => buildProgramRequest(0x6000, new Uint8Array(47))).toThrow();
    expect(() => buildProgramRequest(0x60f0, new Uint8Array(46))).toThrow();
    expect(() => buildProgramRequest(0x5ff0, new Uint8Array(4))).toThrow();
  });

  it('builds read and reset requests and enforces read firewall bounds', () => {
    const read = buildReadRequest(0x6000, 46);
    expect(read[1]).toBe(BOOTLOADER_CMD_READ);
    expect(read[5]).toBe(46);
    expect(read[9]).toBe(46);
    expect(read[13]).toBe(0x00);
    expect(read[14]).toBe(0x60);
    expect(() => buildReadRequest(0x5ff0, 16)).toThrow();
    const reset = buildResetRequest();
    expect(reset[1]).toBe(BOOTLOADER_CMD_RESET);
    expect(Array.from(reset.slice(5, 17)).every((byte) => byte === 0)).toBe(true);
  });

  it('parses and validates a successful read reply', () => {
    const bytes = makeReply({
      command: BOOTLOADER_CMD_READ,
      count: 4,
      total: 4,
      address: 0x6000,
      data: [9, 8, 7, 6],
    });
    const reply = parseBootloaderReply(bytes);
    expect(reply).not.toBeNull();
    expect(reply!.data).toEqual(Uint8Array.from([9, 8, 7, 6]));
    expect(validateBootloaderReply(reply!, READ_EXPECTATION)).toEqual({ ok: true });
  });

  it('reads the controller and dongle identity values', () => {
    const controller = parseBootloaderReply(
      makeReply({
        command: BOOTLOADER_CMD_IDENTITY,
        count: 2,
        total: 2,
        data: [0x1b, 0x30],
      }),
    )!;
    const dongle = parseBootloaderReply(
      makeReply({
        command: BOOTLOADER_CMD_IDENTITY,
        count: 2,
        total: 2,
        data: [0x1c, 0x30],
      }),
    )!;
    expect(readIdentityValue(controller)).toBe(CONTROLLER_BOOTLOADER_IDENTITY);
    expect(readIdentityValue(dongle)).toBe(DONGLE_BOOTLOADER_IDENTITY);
    expect(
      validateBootloaderReply(controller, {
        command: BOOTLOADER_CMD_IDENTITY,
        count: 4,
        total: 4,
        address: 0,
      }),
    ).toEqual({ ok: true });
  });

  it('rejects bad status, wrong command, wrong address, and truncated replies', () => {
    const badStatus = parseBootloaderReply(
      makeReply({
        status: 3,
        command: BOOTLOADER_CMD_READ,
        count: 4,
        total: 4,
        address: 0x6000,
        data: [1, 2, 3, 4],
      }),
    )!;
    expect(validateBootloaderReply(badStatus, READ_EXPECTATION).ok).toBe(false);

    const wrongCommand = parseBootloaderReply(
      makeReply({
        command: BOOTLOADER_CMD_PROGRAM,
        count: 4,
        total: 4,
        address: 0x6000,
        data: [1, 2, 3, 4],
      }),
    )!;
    expect(validateBootloaderReply(wrongCommand, READ_EXPECTATION).ok).toBe(false);

    const wrongAddress = parseBootloaderReply(
      makeReply({
        command: BOOTLOADER_CMD_READ,
        count: 4,
        total: 4,
        address: 0x7000,
        data: [1, 2, 3, 4],
      }),
    )!;
    expect(validateBootloaderReply(wrongAddress, READ_EXPECTATION).ok).toBe(false);

    const truncated = makeReply({ command: BOOTLOADER_CMD_READ, count: 46, total: 46 });
    expect(parseBootloaderReply(truncated.slice(0, 24))).toBeNull();
    const wrongFrame = makeReply({
      frame: 4,
      command: BOOTLOADER_CMD_READ,
      count: 1,
      total: 1,
      data: [1],
    });
    expect(parseBootloaderReply(wrongFrame)).toBeNull();
  });

  it('accepts the erase ACK quirk where count and total clear to zero', () => {
    const reply = parseBootloaderReply(
      makeReply({
        command: BOOTLOADER_CMD_ERASE,
        count: 0,
        total: 0,
        address: 0x6000,
      }),
    )!;
    expect(
      validateBootloaderReply(reply, {
        command: BOOTLOADER_CMD_ERASE,
        count: 0,
        total: 0x1000,
        address: 0x6000,
      }),
    ).toEqual({ ok: true });
    expect(
      validateBootloaderReply({ ...reply, total: 0x1000 } as BootloaderReply, {
        command: BOOTLOADER_CMD_ERASE,
        count: 0,
        total: 0x1000,
        address: 0x6000,
      }).ok,
    ).toBe(false);
  });

  it('validates program and reset replies', () => {
    const program = parseBootloaderReply(
      makeReply({
        command: BOOTLOADER_CMD_PROGRAM,
        count: 4,
        total: PROGRAM_TOTAL,
        address: 0x6000,
      }),
    )!;
    expect(
      validateBootloaderReply(program, {
        command: BOOTLOADER_CMD_PROGRAM,
        count: 4,
        total: PROGRAM_TOTAL,
        address: 0x6000,
      }),
    ).toEqual({ ok: true });

    const reset = parseBootloaderReply(makeReply({ command: BOOTLOADER_CMD_RESET }));
    expect(
      validateBootloaderReply(reset!, {
        command: BOOTLOADER_CMD_RESET,
        count: 0,
        total: 0,
        address: 0,
      }),
    ).toEqual({ ok: true });
  });
});
