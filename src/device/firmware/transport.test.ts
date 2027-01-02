import { describe, expect, it } from 'vitest';
import type { InputReportListener } from '../hid/transport';
import {
  BOOTLOADER_CMD_ERASE,
  BOOTLOADER_CMD_IDENTITY,
  BOOTLOADER_CMD_PROGRAM,
  BOOTLOADER_CMD_READ,
  BOOTLOADER_CMD_RESET,
  BOOTLOADER_PACKET_LENGTH,
  CONTROLLER_BOOTLOADER_IDENTITY,
  PROGRAM_TOTAL,
} from './protocol';
import { BootloaderHidTransport, isBootloaderDevice, isNormalModeDevice } from './transport';
import type { BootloaderHidDevice } from './transport';

function makeReply(options: {
  command: number;
  status?: number;
  count?: number;
  total?: number;
  address?: number;
  data?: number[];
}): Uint8Array {
  const data = options.data ?? [];
  const count = options.count ?? data.length;
  const bytes = new Uint8Array(BOOTLOADER_PACKET_LENGTH);
  bytes[0] = 0;
  bytes[1] = 0x05;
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

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

class TestHid implements BootloaderHidDevice {
  opened = false;
  openCalls = 0;
  closeCalls = 0;
  sent: Array<{ reportId: number; bytes: Uint8Array }> = [];
  vendorId = 0x2dc8;
  productId = 0x3208;
  responder: ((bytes: Uint8Array, emit: (reportId: number, reply: Uint8Array) => void) => void) | null =
    null;
  private readonly listeners = new Set<InputReportListener>();

  async open(): Promise<void> {
    this.openCalls += 1;
    this.opened = true;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    this.opened = false;
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    const copy = Uint8Array.from(
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    );
    this.sent.push({ reportId, bytes: copy });
    this.responder?.(copy, (id, reply) => this.emit(id, reply));
  }

  addEventListener(type: 'inputreport', listener: InputReportListener): void {
    if (type === 'inputreport') {
      this.listeners.add(listener);
    }
  }

  removeEventListener(type: 'inputreport', listener: InputReportListener): void {
    if (type === 'inputreport') {
      this.listeners.delete(listener);
    }
  }

  emit(reportId: number, bytes: Uint8Array): void {
    const copy = Uint8Array.from(bytes);
    const event = { reportId, data: new DataView(copy.buffer) };
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }
}

describe('bootloader WebHID transport', () => {
  it('identifies the controller with an unnumbered 64-byte report', async () => {
    const device = new TestHid();
    device.responder = (request, emit) => {
      const command = u16(request, 1);
      if (command === BOOTLOADER_CMD_IDENTITY) {
        emit(0, makeReply({ command, count: 2, total: 2, data: [0x1b, 0x30] }));
      }
    };
    const transport = new BootloaderHidTransport(device);
    const identity = await transport.identify();
    expect(identity).toBe(CONTROLLER_BOOTLOADER_IDENTITY);
    expect(device.sent).toHaveLength(1);
    expect(device.sent[0]!.reportId).toBe(0);
    expect(device.sent[0]!.bytes).toHaveLength(64);
    expect(device.sent[0]!.bytes[0]).toBe(0x05);
    await transport.close();
    expect(device.closeCalls).toBe(1);
  });

  it('reads flash chunks and rejects replies with the wrong address', async () => {
    const device = new TestHid();
    device.responder = (request, emit) => {
      const command = u16(request, 1);
      const address = u32(request, 13);
      if (command === BOOTLOADER_CMD_READ) {
        // Emit a stale reply for another address first, then the matching reply.
        emit(
          0,
          makeReply({ command, count: 4, total: 4, address: address + 0x100, data: [0, 0, 0, 0] }),
        );
        emit(
          0,
          makeReply({ command, count: 4, total: 4, address, data: [1, 2, 3, 4] }),
        );
      }
    };
    const transport = new BootloaderHidTransport(device);
    const data = await transport.readFlash(0x6000, 4);
    expect(Array.from(data)).toEqual([1, 2, 3, 4]);
  });

  it('accepts the erase ACK with cleared count and total', async () => {
    const device = new TestHid();
    device.responder = (request, emit) => {
      const command = u16(request, 1);
      if (command === BOOTLOADER_CMD_ERASE) {
        const address = u32(request, 13);
        emit(0, makeReply({ command, count: 0, total: 0, address }));
      }
    };
    const transport = new BootloaderHidTransport(device);
    await expect(transport.eraseSector(0x6000)).resolves.toBeUndefined();
    expect(device.sent).toHaveLength(1);
    expect(u32(device.sent[0]!.bytes, 9)).toBe(0x1000);
  });

  it('reports a non-zero bootloader status for erase as a failure', async () => {
    const device = new TestHid();
    device.responder = (request, emit) => {
      const command = u16(request, 1);
      if (command === BOOTLOADER_CMD_ERASE) {
        const address = u32(request, 13);
        emit(0, makeReply({ command, status: 5, count: 0, total: 0, address }));
      }
    };
    const transport = new BootloaderHidTransport(device);
    await expect(transport.eraseSector(0x6000)).rejects.toThrow(/status/);
  });

  it('sends program chunks with count, total, and echoed reply', async () => {
    const device = new TestHid();
    device.responder = (request, emit) => {
      const command = u16(request, 1);
      if (command === BOOTLOADER_CMD_PROGRAM) {
        const count = u16(request, 5);
        const address = u32(request, 13);
        emit(
          0,
          makeReply({ command, count, total: PROGRAM_TOTAL, address }),
        );
      }
    };
    const transport = new BootloaderHidTransport(device);
    await transport.program(0x6000, Uint8Array.from([1, 2, 3, 4]));
    expect(device.sent).toHaveLength(1);
    expect(u16(device.sent[0]!.bytes, 5)).toBe(4);
    expect(u32(device.sent[0]!.bytes, 9)).toBe(PROGRAM_TOTAL);
  });

  it('retries only identity and read timeouts, never erase, program, or reset', async () => {
    const silent = new TestHid();
    const identifyTransport = new BootloaderHidTransport(silent, {
      identityTimeoutMs: 5,
      maxIdentityRetries: 2,
    });
    await expect(identifyTransport.identify()).rejects.toThrow(/timed out/);
    expect(silent.sent).toHaveLength(3);

    const readSilent = new TestHid();
    const readTransport = new BootloaderHidTransport(readSilent, {
      readTimeoutMs: 5,
      maxReadRetries: 2,
    });
    await expect(readTransport.readFlash(0x6000, 4)).rejects.toThrow(/timed out/);
    expect(readSilent.sent).toHaveLength(3);

    const eraseSilent = new TestHid();
    const eraseTransport = new BootloaderHidTransport(eraseSilent, {
      eraseTimeoutMs: 5,
    });
    await expect(eraseTransport.eraseSector(0x6000)).rejects.toThrow(/timed out/);
    expect(eraseSilent.sent).toHaveLength(1);

    const programSilent = new TestHid();
    const programTransport = new BootloaderHidTransport(programSilent, {
      programTimeoutMs: 5,
    });
    await expect(
      programTransport.program(0x6000, Uint8Array.from([1, 2])),
    ).rejects.toThrow(/timed out/);
    expect(programSilent.sent).toHaveLength(1);
  });

  it('accepts a reset ACK or a reset timeout without retry', async () => {
    const ackDevice = new TestHid();
    ackDevice.responder = (request, emit) => {
      const command = u16(request, 1);
      if (command === BOOTLOADER_CMD_RESET) {
        emit(0, makeReply({ command, count: 0, total: 0, address: 0 }));
      }
    };
    const ackTransport = new BootloaderHidTransport(ackDevice);
    await expect(ackTransport.reset()).resolves.toBeUndefined();
    expect(ackDevice.sent).toHaveLength(1);

    const silent = new TestHid();
    const timeoutTransport = new BootloaderHidTransport(silent, { resetTimeoutMs: 5 });
    await expect(timeoutTransport.reset()).resolves.toBeUndefined();
    expect(silent.sent).toHaveLength(1);
  });

  it('classifies bootloader and normal-mode HID devices by VID/PID and usage page', () => {
    const bootloaderCollections = [{ usagePage: 0x008c, usage: 1, type: 'application' }] as unknown as HIDCollectionInfo[];
    const normalCollections = [{ usagePage: 0xff7a, usage: 1, type: 'application' }] as unknown as HIDCollectionInfo[];
    expect(
      isBootloaderDevice({ vendorId: 0x2dc8, productId: 0x3208, collections: bootloaderCollections }),
    ).toBe(true);
    expect(
      isBootloaderDevice({ vendorId: 0x2dc8, productId: 0x3208, collections: normalCollections }),
    ).toBe(false);
    expect(
      isNormalModeDevice({ vendorId: 0x2dc8, productId: 0x310a, collections: normalCollections }),
    ).toBe(true);
    expect(
      isNormalModeDevice({ vendorId: 0x2dc8, productId: 0x3208, collections: normalCollections }),
    ).toBe(false);
  });
});
