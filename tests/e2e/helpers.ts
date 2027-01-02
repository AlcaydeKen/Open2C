import type { Download, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export type MockHidProfile = 'u2c' | 'generic' | 'dualsense' | 'ultimate2' | 'bootloader';

export interface MockHidOptions {
  /** Picker result: grant returns the mock device, deny rejects, empty returns []. */
  request?: 'grant' | 'deny' | 'empty';
  /** When true, getDevices() returns the device before any prompt. */
  knownDevice?: boolean;
  /** Probe reply mode. no-reply drops both replies; c1-timeout drops only c1. */
  probeMode?: 'ok' | 'no-reply' | 'c1-timeout';
  /** Device profile. Default is the 8BitDo Ultimate 2C; generic is a gamepad HID device. */
  profile?: MockHidProfile;
  /** Dev-only mock gate for the guarded write engine E2E flow. Never used in production. */
  onboardVerified?: boolean;
  /** Dev-only mock gate for the guarded firmware flasher E2E flow. Never used in production. */
  firmwareFlasherVerified?: boolean;
  /** Dev-only stock payload hash override so synthetic test flash can exercise the patch catalog. */
  firmwarePatchCatalogStockSha256?: string;
  /** When true, commit corrupts the staged record so read-back verification fails. */
  corruptOnCommit?: boolean;
}

export interface MockHidHandle {
  adapter: {
    requestCalls: number;
    lastFilters?: Array<{ vendorId?: number; usagePage?: number }>;
  };
  device: {
    opened: boolean;
    sentReports: Array<{ reportId: number; bytes: number[] }>;
  };
  onboardVerified: boolean;
  firmwareFlasherVerified: boolean;
  firmwarePatchCatalogStockSha256?: string;
  getFlash: () => number[];
  emitDisconnect: () => void;
  emitConnect: () => void;
  emitInputReport: (reportId: number, bytes: number[]) => void;
  getRecord: () => number[];
}

export const MOCK_FLASH_START = 0x6000;
export const MOCK_FLASH_SIZE = 0x13000;

/** Deterministic synthetic stock flash for E2E tests. No real firmware bytes. */
export function buildMockStockFlash(): Buffer {
  const image = Buffer.alloc(MOCK_FLASH_SIZE);
  for (let index = 0; index < image.length; index += 1) {
    image[index] = (index * 7 + 3) & 0xff;
  }
  image.set([0x4b, 0x4e, 0x4c, 0x54], 8);
  image.writeUInt32LE(0x12274, 24);
  return image;
}

export async function installMockHid(page: Page, options: MockHidOptions = {}): Promise<void> {
  await page.addInitScript((opts: MockHidOptions) => {
    type ReportListener = (event: { reportId: number; data: DataView }) => void;
    type ConnectionListener = (event: { device: unknown }) => void;

    const reportListeners = new Set<ReportListener>();
    const adapterListeners: Record<string, Set<ConnectionListener>> = {
      connect: new Set(),
      disconnect: new Set(),
    };

    const profile = opts.profile ?? 'u2c';
    const generic = profile === 'generic';
    const dualsense = profile === 'dualsense';
    const ultimate2 = profile === 'ultimate2';
    const bootloader = profile === 'bootloader';
    const collections = generic
      ? [
          {
            usagePage: 0x01,
            usage: 0x05,
            type: 'application',
            children: [],
            inputReports: [],
            outputReports: [],
            featureReports: [],
          },
        ]
      : dualsense
        ? [
            {
              usagePage: 0x01,
              usage: 0x05,
              type: 'application',
              children: [],
              inputReports: [{ reportId: 0x01, items: [] }],
              outputReports: [{ reportId: 0x02, items: [] }],
              featureReports: [{ reportId: 0x20, items: [] }],
            },
          ]
        : [
            {
              usagePage: bootloader ? 0x008c : 0xff7a,
              usage: 0x01,
              type: 'application',
              children: [],
              inputReports: [],
              outputReports: [],
              featureReports: [],
            },
          ];

    const identifyReply = [0x22, 0x6d, 0x00, 0x00, 0x00, 0x1b, 0x30, 0x01];
    const c1Reply = [
      0x05, 0x00, 0x00, 0xc1, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0x34, 0x84, 0x00, 0xf0, 0x33,
      0x84, 0x00, 0x00, 0x10,
    ];

    // Ultimate 2 mock config record: 1592 bytes with 3 slots.
    const staging = new Uint8Array(1592);
    const writeName = (offset: number, name: string) => {
      for (let index = 0; index < name.length; index += 1) {
        const code = name.charCodeAt(index);
        staging[offset + index * 2] = (code >>> 8) & 0xff;
        staging[offset + index * 2 + 1] = code & 0xff;
      }
    };
    writeName(16, 'Profile 1');
    writeName(48, 'Profile 2');
    writeName(80, 'Profile 3');
    for (const offset of [176, 184, 192]) {
      staging[offset] = 0;
      staging[offset + 1] = 255;
      staging[offset + 2] = 0;
      staging[offset + 3] = 255;
    }

    let commitCount = 0;

    // Synthetic bootloader flash for [0x6000, 0x19000). Mirrors buildMockStockFlash().
    const FLASH_START = 0x6000;
    const FLASH_SIZE = 0x13000;
    const flash = new Uint8Array(FLASH_SIZE);
    for (let index = 0; index < FLASH_SIZE; index += 1) {
      flash[index] = (index * 7 + 3) & 0xff;
    }
    flash.set([0x4b, 0x4e, 0x4c, 0x54], 8);
    flash[24] = 0x74;
    flash[25] = 0x22;
    flash[26] = 0x01;
    flash[27] = 0x00;
    let normalRequested = false;

    const crc16 = (data: number[]) => {
      let crc = 0xffff;
      for (const byte of data) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit += 1) {
          crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
        }
      }
      return crc & 0xffff;
    };

    const device = {
      vendorId: generic ? 0x1234 : dualsense ? 0x054c : 0x2dc8,
      productId: generic
        ? 0x5678
        : dualsense
          ? 0x0ce6
          : ultimate2
            ? 0x310b
            : bootloader
              ? 0x3208
              : 0x310a,
      productName: generic
        ? 'Generic USB Gamepad'
        : dualsense
          ? 'Sony DualSense'
          : ultimate2
            ? '8BitDo Ultimate 2 Wireless'
            : bootloader
              ? '8BitDo Ultimate 2C Bootloader'
              : '8BitDo Ultimate 2C',
      opened: false,
      collections,
      sentReports: [] as Array<{ reportId: number; bytes: number[] }>,
      async open() {
        this.opened = true;
      },
      async close() {
        this.opened = false;
      },
      async getFeatureReport(reportId: number) {
        if (dualsense && reportId === 0x20) {
          const text = 'DS-FW-1.0';
          const bytes = Uint8Array.from(Array.from(text, (char) => char.charCodeAt(0)));
          return new DataView(bytes.buffer);
        }
        throw new DOMException('Feature report is not available', 'NotSupportedError');
      },
      addEventListener(type: string, listener: ReportListener) {
        if (type === 'inputreport') {
          reportListeners.add(listener);
        }
      },
      removeEventListener(type: string, listener: ReportListener) {
        if (type === 'inputreport') {
          reportListeners.delete(listener);
        }
      },
      emitReport(reportId: number, bytes: number[]) {
        const copy = Uint8Array.from(bytes);
        const event = { reportId, data: new DataView(copy.buffer) };
        for (const listener of [...reportListeners]) {
          listener(event);
        }
      },
      async sendReport(reportId: number, data: BufferSource) {
        const view =
          data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        const bytes = Array.from(view);
        this.sentReports.push({ reportId, bytes });

        if (dualsense) {
          return;
        }
        if (bootloader) {
          const readU16 = (offset: number) => bytes[offset] | (bytes[offset + 1] << 8);
          const readU32 = (offset: number) =>
            (bytes[offset] |
              (bytes[offset + 1] << 8) |
              (bytes[offset + 2] << 16) |
              (bytes[offset + 3] << 24)) >>>
            0;
          const command = readU16(1);
          const reqCount = readU16(5);
          const address = readU32(13);
          const data = bytes.slice(17, 17 + reqCount);
          const reply = new Array(64).fill(0);
          reply[0] = 0;
          reply[1] = 0x05;
          let replyCount = 0;
          let replyTotal = 0;
          let replyAddress = address;
          let replyData: number[] = [];
          if (command === 8) {
            replyCount = 2;
            replyTotal = 2;
            replyAddress = 0;
            replyData = [0x1b, 0x30];
          } else if (command === 5) {
            const start = address - FLASH_START;
            replyData = Array.from(flash.slice(start, start + reqCount));
            replyCount = reqCount;
            replyTotal = reqCount;
          } else if (command === 4) {
            const start = address - FLASH_START;
            flash.fill(0xff, start, start + 0x1000);
            replyCount = 0;
            replyTotal = 0;
          } else if (command === 3) {
            const start = address - FLASH_START;
            flash.set(Uint8Array.from(data), start);
            replyCount = reqCount;
            replyTotal = 0x13000;
          } else if (command === 7) {
            replyCount = 0;
            replyTotal = 0;
            replyAddress = 0;
          }
          reply[4] = command & 0xff;
          reply[5] = (command >>> 8) & 0xff;
          reply[6] = replyCount & 0xff;
          reply[7] = (replyCount >>> 8) & 0xff;
          reply[10] = replyTotal & 0xff;
          reply[11] = (replyTotal >>> 8) & 0xff;
          reply[12] = (replyTotal >>> 16) & 0xff;
          reply[13] = (replyTotal >>> 24) & 0xff;
          reply[14] = replyAddress & 0xff;
          reply[15] = (replyAddress >>> 8) & 0xff;
          reply[16] = (replyAddress >>> 16) & 0xff;
          reply[17] = (replyAddress >>> 24) & 0xff;
          for (let index = 0; index < replyData.length; index += 1) {
            reply[18 + index] = replyData[index];
          }
          device.emitReport(0, reply);
          if (command === 7) {
            setTimeout(() => switchToNormalMode(), 0);
          }
          return;
        }
        if (ultimate2) {
          const command = bytes[1] | (bytes[2] << 8);
          const length = bytes[5] | (bytes[6] << 8);
          const total = (bytes[9] | (bytes[10] << 8) | (bytes[11] << 16) | (bytes[12] << 24)) >>> 0;
          const offset = (bytes[13] | (bytes[14] << 8) | (bytes[15] << 16) | (bytes[16] << 24)) >>> 0;
          const payloadData = bytes.slice(17, 17 + length);
          let replyData: number[] = [];
          if (command === 0x0002) {
            const limit = total > 0 ? total : 1592;
            replyData = Array.from(staging.slice(offset, Math.min(limit, offset + 45)));
          } else if (command === 0x0003) {
            staging.set(Uint8Array.from(payloadData), offset);
          } else if (command === 0x0004) {
            commitCount += 1;
            if (opts.corruptOnCommit && commitCount === 1) {
              staging[16] ^= 0xff;
            }
          }
          const crc = crc16(replyData);
          const reply = new Array(17 + replyData.length).fill(0);
          reply[0] = 0x04;
          reply[1] = 0x04;
          reply[2] = 0x00;
          reply[3] = command & 0xff;
          reply[4] = (command >>> 8) & 0xff;
          reply[5] = replyData.length & 0xff;
          reply[6] = (replyData.length >>> 8) & 0xff;
          reply[7] = crc & 0xff;
          reply[8] = (crc >>> 8) & 0xff;
          reply[9] = total & 0xff;
          reply[10] = (total >>> 8) & 0xff;
          reply[11] = 0;
          reply[12] = 0;
          reply[13] = offset & 0xff;
          reply[14] = (offset >>> 8) & 0xff;
          reply[15] = 0;
          reply[16] = 0;
          for (let index = 0; index < replyData.length; index += 1) {
            reply[17 + index] = replyData[index];
          }
          setTimeout(() => device.emitReport(0x02, reply), 0);
          return;
        }
        if (opts.probeMode === 'no-reply') {
          return;
        }
        const isC1 = bytes[1] === 0xc1;
        if (opts.probeMode === 'c1-timeout' && isC1) {
          return;
        }
        setTimeout(() => {
          device.emitReport(0x02, isC1 ? c1Reply : identifyReply);
        }, 0);
      },
    };

    const normalDevice = {
      vendorId: 0x2dc8,
      productId: 0x310a,
      productName: '8BitDo Ultimate 2C',
      opened: false,
      collections: [
        {
          usagePage: 0xff7a,
          usage: 0x01,
          type: 'application',
          children: [],
          inputReports: [],
          outputReports: [],
          featureReports: [],
        },
      ],
      sentReports: [] as Array<{ reportId: number; bytes: number[] }>,
      async open() {
        this.opened = true;
      },
      async close() {
        this.opened = false;
      },
      addEventListener() {},
      removeEventListener() {},
      async sendReport() {},
    };

    function switchToNormalMode() {
      normalRequested = true;
      for (const listener of [...adapterListeners.disconnect]) {
        listener({ device });
      }
      for (const listener of [...adapterListeners.connect]) {
        listener({ device: normalDevice });
      }
    }

    const adapter = {
      requestCalls: 0,
      lastFilters: undefined as Array<{ vendorId?: number; usagePage?: number }> | undefined,
      async requestDevice(requestOptions: {
        filters?: Array<{ vendorId?: number; usagePage?: number }>;
      }) {
        adapter.requestCalls += 1;
        adapter.lastFilters = requestOptions?.filters;
        if (opts.request === 'deny') {
          throw new DOMException('User denied the request', 'NotAllowedError');
        }
        if (opts.request === 'empty') {
          return [];
        }
        return [normalRequested ? normalDevice : device];
      },
      async getDevices() {
        if (bootloader && normalRequested) {
          return [normalDevice];
        }
        return opts.knownDevice ? [device] : [];
      },
      addEventListener(type: string, listener: ConnectionListener) {
        adapterListeners[type]?.add(listener);
      },
      removeEventListener(type: string, listener: ConnectionListener) {
        adapterListeners[type]?.delete(listener);
      },
    };

    Object.defineProperty(navigator, 'hid', { value: adapter, configurable: true });
    (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid = {
      adapter,
      device,
      onboardVerified: opts.onboardVerified === true,
      firmwareFlasherVerified: opts.firmwareFlasherVerified === true,
      firmwarePatchCatalogStockSha256: opts.firmwarePatchCatalogStockSha256,
      getFlash() {
        return Array.from(flash);
      },
      emitDisconnect() {
        for (const listener of [...adapterListeners.disconnect]) {
          listener({ device });
        }
      },
      emitConnect() {
        for (const listener of [...adapterListeners.connect]) {
          listener({ device });
        }
      },
      emitInputReport(reportId: number, bytes: number[]) {
        device.emitReport(reportId, bytes);
      },
      getRecord() {
        return Array.from(staging);
      },
    };
  }, options);
}

export interface MockGamepadState {
  connected: boolean;
  buttons: number[];
  axes: number[];
  /** Optional [L2, R2] values. When set, these override buttons[6] and buttons[7]. */
  triggers?: [number, number];
}

export interface MockGamepadHandle {
  set: (next: Partial<MockGamepadState>) => void;
  reset: () => void;
}

export interface MockGamepadOptions {
  /** Gamepad.id string reported by the mock. */
  id?: string;
  /** Gamepad.mapping value. Use an empty string for a non-standard mapping. */
  mapping?: string;
}

export async function installMockGamepad(
  page: Page,
  options: MockGamepadOptions = {},
): Promise<void> {
  await page.addInitScript((opts: MockGamepadOptions) => {
    let state: MockGamepadState = { connected: false, buttons: [], axes: [0, 0, 0, 0] };
    let timestamp = 0;

    const sameNumbers = (left: number[] | undefined, right: number[] | undefined) => {
      if (!left && !right) {
        return true;
      }
      if (!left || !right || left.length !== right.length) {
        return false;
      }
      return left.every((value, index) => value === right[index]);
    };

    const read = () => {
      if (!state.connected) {
        return [];
      }
      return [
        {
          id: opts.id ?? 'Mock 8BitDo Ultimate 2C (STANDARD GAMEPAD)',
          index: 0,
          connected: true,
          mapping: opts.mapping ?? 'standard',
          timestamp,
          axes: state.axes.slice(),
          buttons: Array.from({ length: 17 }, (_, index) => {
            const value =
              index === 6
                ? (state.triggers?.[0] ?? state.buttons[6] ?? 0)
                : index === 7
                  ? (state.triggers?.[1] ?? state.buttons[7] ?? 0)
                  : (state.buttons[index] ?? 0);
            return { pressed: value > 0.5, touched: value > 0, value };
          }),
        },
      ];
    };

    Object.defineProperty(navigator, 'getGamepads', { value: read, configurable: true });
    (window as unknown as { __open2cMockGamepad?: MockGamepadHandle }).__open2cMockGamepad = {
      set(next) {
        const nextConnected = next.connected ?? state.connected;
        const nextButtons = next.buttons ?? state.buttons;
        const nextAxes = next.axes ?? state.axes;
        const nextTriggers = next.triggers ?? state.triggers;
        const changed =
          nextConnected !== state.connected ||
          !sameNumbers(nextButtons, state.buttons) ||
          !sameNumbers(nextAxes, state.axes) ||
          !sameNumbers(nextTriggers, state.triggers);
        state = {
          ...state,
          connected: nextConnected,
          buttons: nextButtons,
          axes: nextAxes,
          triggers: nextTriggers,
        };
        if (changed) {
          timestamp = performance.now();
        }
      },
      reset() {
        state = { connected: false, buttons: [], axes: [0, 0, 0, 0] };
        timestamp = 0;
      },
    };
  }, options);
}

export async function setMockGamepad(
  page: Page,
  state: Partial<MockGamepadState>,
): Promise<void> {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

export async function readDownloadText(download: Download): Promise<string> {
  const path = await download.path();
  if (!path) {
    throw new Error('Download has no local path.');
  }
  return readFile(path, 'utf8');
}
