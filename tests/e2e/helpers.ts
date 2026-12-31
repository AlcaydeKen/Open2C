import type { Download, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export interface MockHidOptions {
  /** Picker result: grant returns the mock device, deny rejects, empty returns []. */
  request?: 'grant' | 'deny' | 'empty';
  /** When true, getDevices() returns the device before any prompt. */
  knownDevice?: boolean;
  /** Probe reply mode. no-reply drops both replies; c1-timeout drops only c1. */
  probeMode?: 'ok' | 'no-reply' | 'c1-timeout';
  /** Device profile. Default is the 8BitDo Ultimate 2C; generic is a gamepad HID device. */
  profile?: 'u2c' | 'generic';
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
  emitDisconnect: () => void;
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

    const generic = opts.profile === 'generic';
    const collections = [
      generic
        ? {
            usagePage: 0x01,
            usage: 0x05,
            type: 'application',
            children: [],
            inputReports: [],
            outputReports: [],
            featureReports: [],
          }
        : {
            usagePage: 0xff7a,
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

    const device = {
      vendorId: generic ? 0x1234 : 0x2dc8,
      productId: generic ? 0x5678 : 0x310a,
      productName: generic ? 'Generic USB Gamepad' : '8BitDo Ultimate 2C',
      opened: false,
      collections,
      sentReports: [] as Array<{ reportId: number; bytes: number[] }>,
      async open() {
        this.opened = true;
      },
      async close() {
        this.opened = false;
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
        return opts.request === 'empty' ? [] : [device];
      },
      async getDevices() {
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
      emitDisconnect() {
        for (const listener of [...adapterListeners.disconnect]) {
          listener({ device });
        }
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
