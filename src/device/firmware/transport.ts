/**
 * WebHID transport for the Ultimate 2C bootloader (2DC8:3208, page 0x008C).
 * All bootloader sendReport calls live here. One request is in flight at a time.
 */

import type { InputReportListener, ProbeDevice } from '../hid/transport';
import {
  BOOTLOADER_CMD_ERASE,
  BOOTLOADER_CMD_IDENTITY,
  BOOTLOADER_CMD_PROGRAM,
  BOOTLOADER_CMD_READ,
  BOOTLOADER_CMD_RESET,
  BOOTLOADER_PRODUCT_ID,
  BOOTLOADER_REPORT_ID,
  BOOTLOADER_USAGE_PAGE,
  BOOTLOADER_VENDOR_ID,
  IDENTITY_REQUEST_COUNT,
  NORMAL_PRODUCT_ID,
  NORMAL_USAGE_PAGE,
  NORMAL_VENDOR_ID,
  PROGRAM_TOTAL,
  buildEraseRequest,
  buildIdentityRequest,
  buildProgramRequest,
  buildReadRequest,
  buildResetRequest,
  parseBootloaderReply,
  readIdentityValue,
  validateBootloaderReply,
  type BootloaderReply,
  type BootloaderRequestExpectation,
} from './protocol';
import { SECTOR_SIZE } from './firewall';

export interface BootloaderHidDevice extends ProbeDevice {
  readonly opened?: boolean;
  readonly vendorId?: number;
  readonly productId?: number;
}

/** Minimal transport surface consumed by the pure pipeline. */
export interface BootloaderTransport {
  identify(): Promise<number>;
  readFlash(address: number, length: number): Promise<Uint8Array>;
  eraseSector(address: number): Promise<void>;
  program(address: number, data: Uint8Array): Promise<void>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export interface BootloaderTransportOptions {
  timeoutMs?: number;
  identityTimeoutMs?: number;
  readTimeoutMs?: number;
  eraseTimeoutMs?: number;
  programTimeoutMs?: number;
  resetTimeoutMs?: number;
  maxReadRetries?: number;
  maxIdentityRetries?: number;
}

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_IDENTITY_TIMEOUT_MS = 1000;
const DEFAULT_ERASE_TIMEOUT_MS = 10000;
const DEFAULT_MAX_RETRIES = 2;

function isTimeout(error: unknown): boolean {
  return error instanceof Error && /timed out/i.test(error.message);
}

export class BootloaderHidTransport implements BootloaderTransport {
  private readonly device: BootloaderHidDevice;
  private readonly options: Required<BootloaderTransportOptions>;
  private openedByTransport = false;

  constructor(device: BootloaderHidDevice, options: BootloaderTransportOptions = {}) {
    this.device = device;
    const baseTimeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.options = {
      timeoutMs: baseTimeout,
      identityTimeoutMs: options.identityTimeoutMs ?? DEFAULT_IDENTITY_TIMEOUT_MS,
      readTimeoutMs: options.readTimeoutMs ?? baseTimeout,
      eraseTimeoutMs: options.eraseTimeoutMs ?? DEFAULT_ERASE_TIMEOUT_MS,
      programTimeoutMs: options.programTimeoutMs ?? baseTimeout,
      resetTimeoutMs: options.resetTimeoutMs ?? baseTimeout,
      maxReadRetries: options.maxReadRetries ?? DEFAULT_MAX_RETRIES,
      maxIdentityRetries: options.maxIdentityRetries ?? DEFAULT_MAX_RETRIES,
    };
  }

  private async ensureOpen(): Promise<void> {
    if (!this.device.opened) {
      await this.device.open();
      this.openedByTransport = true;
    }
  }

  async close(): Promise<void> {
    if (this.openedByTransport && this.device.opened) {
      await this.device.close();
    }
    this.openedByTransport = false;
  }

  private async requestForReply(
    packet: Uint8Array,
    expectation: BootloaderRequestExpectation,
    timeoutMs: number,
  ): Promise<BootloaderReply> {
    await this.ensureOpen();
    return new Promise<BootloaderReply>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined = undefined;
      const finish = (value: BootloaderReply | Error) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer) {
          clearTimeout(timer);
        }
        this.device.removeEventListener('inputreport', listener);
        if (value instanceof Error) {
          reject(value);
        } else {
          resolve(value);
        }
      };
      const listener: InputReportListener = (event) => {
        if (event.reportId !== BOOTLOADER_REPORT_ID) {
          return;
        }
        const bytes = Uint8Array.from(
          new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength),
        );
        const reply = parseBootloaderReply(bytes);
        if (!reply || reply.command !== expectation.command) {
          return;
        }
        const check = validateBootloaderReply(reply, expectation);
        if (!check.ok) {
          if (reply.address === expectation.address) {
            finish(new Error(check.reason));
          }
          return;
        }
        finish(reply);
      };
      timer = setTimeout(() => {
        finish(new Error(`Bootloader command ${expectation.command} timed out.`));
      }, timeoutMs);
      this.device.addEventListener('inputreport', listener);
      void this.device
        .sendReport(BOOTLOADER_REPORT_ID, packet.buffer as ArrayBuffer)
        .catch((error: unknown) => {
          finish(error instanceof Error ? error : new Error('Bootloader report send failed.'));
        });
    });
  }

  async identify(): Promise<number> {
    const packet = buildIdentityRequest();
    const expectation: BootloaderRequestExpectation = {
      command: BOOTLOADER_CMD_IDENTITY,
      count: IDENTITY_REQUEST_COUNT,
      total: IDENTITY_REQUEST_COUNT,
      address: 0,
    };
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= this.options.maxIdentityRetries; attempt += 1) {
      try {
        const reply = await this.requestForReply(
          packet,
          expectation,
          this.options.identityTimeoutMs,
        );
        return readIdentityValue(reply);
      } catch (error) {
        lastError = error;
        if (!isTimeout(error)) {
          throw error;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Bootloader identity failed.');
  }

  async readFlash(address: number, length: number): Promise<Uint8Array> {
    const packet = buildReadRequest(address, length);
    const expectation: BootloaderRequestExpectation = {
      command: BOOTLOADER_CMD_READ,
      count: length,
      total: length,
      address,
    };
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= this.options.maxReadRetries; attempt += 1) {
      try {
        const reply = await this.requestForReply(packet, expectation, this.options.readTimeoutMs);
        if (reply.data.length !== length) {
          throw new Error('Bootloader read returned an unexpected byte count.');
        }
        return reply.data;
      } catch (error) {
        lastError = error;
        if (!isTimeout(error)) {
          throw error;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Bootloader read failed.');
  }

  async eraseSector(address: number): Promise<void> {
    const packet = buildEraseRequest(address, SECTOR_SIZE);
    await this.requestForReply(
      packet,
      { command: BOOTLOADER_CMD_ERASE, count: 0, total: SECTOR_SIZE, address },
      this.options.eraseTimeoutMs,
    );
  }

  async program(address: number, data: Uint8Array): Promise<void> {
    const packet = buildProgramRequest(address, data);
    await this.requestForReply(
      packet,
      { command: BOOTLOADER_CMD_PROGRAM, count: data.length, total: PROGRAM_TOTAL, address },
      this.options.programTimeoutMs,
    );
  }

  async reset(): Promise<void> {
    const packet = buildResetRequest();
    try {
      await this.requestForReply(
        packet,
        { command: BOOTLOADER_CMD_RESET, count: 0, total: 0, address: 0 },
        this.options.resetTimeoutMs,
      );
    } catch (error) {
      // Some units disconnect before an ACK. Stage 4 still requires normal-mode
      // re-enumeration, so a timeout here is not success and is not retried.
      if (isTimeout(error)) {
        return;
      }
      throw error;
    }
  }
}

export function isBootloaderDevice(device: {
  vendorId: number;
  productId: number;
  collections?: readonly HIDCollectionInfo[];
}): boolean {
  if (
    device.vendorId !== BOOTLOADER_VENDOR_ID ||
    device.productId !== BOOTLOADER_PRODUCT_ID
  ) {
    return false;
  }
  return collectUsagePages(device.collections ?? []).includes(BOOTLOADER_USAGE_PAGE);
}

export function isNormalModeDevice(device: {
  vendorId: number;
  productId: number;
  collections?: readonly HIDCollectionInfo[];
}): boolean {
  if (device.vendorId !== NORMAL_VENDOR_ID || device.productId !== NORMAL_PRODUCT_ID) {
    return false;
  }
  return collectUsagePages(device.collections ?? []).includes(NORMAL_USAGE_PAGE);
}

function collectUsagePages(collections: readonly HIDCollectionInfo[]): number[] {
  const pages = new Set<number>();
  const visit = (collection: HIDCollectionInfo) => {
    pages.add(collection.usagePage);
    for (const child of collection.children ?? []) {
      visit(child);
    }
  };
  for (const collection of collections ?? []) {
    visit(collection);
  }
  return [...pages];
}

/** Polls and listens for normal-mode 2DC8:310A re-enumeration. WebHID only. */
export function createNormalModeWatcher(options: { pollIntervalMs?: number } = {}): {
  isPresent: () => Promise<boolean>;
  subscribe: (listener: () => void) => () => void;
} {
  const pollIntervalMs = options.pollIntervalMs ?? 250;
  const isPresent = async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.hid) {
      return false;
    }
    const devices = await navigator.hid.getDevices();
    return devices.some((device) => isNormalModeDevice(device));
  };
  const subscribe = (listener: () => void): (() => void) => {
    if (typeof navigator === 'undefined' || !navigator.hid) {
      return () => {};
    }
    let active = true;
    const onConnect = () => {
      if (active) {
        listener();
      }
    };
    navigator.hid.addEventListener('connect', onConnect);
    const timer = setInterval(() => {
      if (active) {
        listener();
      }
    }, pollIntervalMs);
    return () => {
      active = false;
      clearInterval(timer);
      navigator.hid?.removeEventListener('connect', onConnect);
    };
  };
  return { isPresent, subscribe };
}
