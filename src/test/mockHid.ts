import type {
  InputReportEventLike,
  InputReportListener,
  ProbeDevice,
} from '../device/hid/transport';

export interface MockHidDeviceOptions {
  vendorId?: number;
  productId?: number;
  productName?: string;
  openError?: Error;
  reply?: { reportId: number; bytes: Uint8Array } | null;
  /** Optional per-send replies. When set, each sendReport shifts one entry. */
  replies?: Array<{ reportId: number; bytes: Uint8Array } | null>;
  collections?: readonly HIDCollectionInfo[];
}

export interface SentReport {
  reportId: number;
  payload: Uint8Array;
}

export const DEFAULT_VENDOR_COLLECTIONS: readonly HIDCollectionInfo[] = [
  {
    usagePage: 0xff7a,
    usage: 0x01,
    type: 'application',
    children: [],
    inputReports: [],
    outputReports: [],
    featureReports: [],
  },
];

function copyBytes(data: BufferSource): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data.slice(0));
  }
  return Uint8Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
}

export class MockHidDevice implements ProbeDevice {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: readonly HIDCollectionInfo[];
  opened = false;
  openCalls = 0;
  closeCalls = 0;
  sentReports: SentReport[] = [];

  private readonly openError?: Error;
  private readonly reply: { reportId: number; bytes: Uint8Array } | null;
  private readonly replies?: Array<{ reportId: number; bytes: Uint8Array } | null>;
  private readonly listeners = new Set<InputReportListener>();

  constructor(options: MockHidDeviceOptions = {}) {
    this.vendorId = options.vendorId ?? 0x2dc8;
    this.productId = options.productId ?? 0x310a;
    this.productName = options.productName ?? '8BitDo Ultimate 2C';
    this.collections = options.collections ?? DEFAULT_VENDOR_COLLECTIONS;
    this.openError = options.openError;
    this.reply = options.reply ?? null;
    this.replies = options.replies;
  }

  async open(): Promise<void> {
    this.openCalls += 1;
    if (this.openError) {
      throw this.openError;
    }
    this.opened = true;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    this.opened = false;
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    this.sentReports.push({ reportId, payload: copyBytes(data) });
    const next = this.replies ? (this.replies.shift() ?? null) : this.reply;
    if (next) {
      const { reportId: replyId, bytes } = next;
      queueMicrotask(() => this.emitInputReport(replyId, bytes));
    }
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

  emitInputReport(reportId: number, bytes: Uint8Array): void {
    if (this.listeners.size === 0) {
      return;
    }
    const copy = Uint8Array.from(bytes);
    const event: InputReportEventLike = { reportId, data: new DataView(copy.buffer) };
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }

  listenerCount(): number {
    return this.listeners.size;
  }
}

export interface MockRequestOptions {
  filters?: Array<{ vendorId?: number; productId?: number; usagePage?: number }>;
}

type MockConnectionListener = (event: { device: MockHidDevice }) => void;

/** Stands in for navigator.hid in tests. No hardware or browser permission needed. */
export class MockHidAdapter {
  requestCalls = 0;
  lastFilters: MockRequestOptions['filters'];
  /** When set, requestDevice rejects with this error. */
  requestError: unknown = null;
  private readonly listeners = new Map<'connect' | 'disconnect', Set<MockConnectionListener>>();

  constructor(
    readonly devices: MockHidDevice[] = [],
    options: { requestError?: unknown } = {},
  ) {
    this.requestError = options.requestError ?? null;
  }

  async requestDevice(options: MockRequestOptions = {}): Promise<MockHidDevice[]> {
    this.requestCalls += 1;
    this.lastFilters = options.filters;
    if (this.requestError) {
      throw this.requestError;
    }
    return this.devices;
  }

  async getDevices(): Promise<MockHidDevice[]> {
    return this.devices;
  }

  addEventListener(type: 'connect' | 'disconnect', listener: MockConnectionListener): void {
    const set = this.listeners.get(type) ?? new Set<MockConnectionListener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: 'connect' | 'disconnect', listener: MockConnectionListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  emitConnect(device: MockHidDevice): void {
    this.emit('connect', device);
  }

  emitDisconnect(device: MockHidDevice): void {
    this.emit('disconnect', device);
  }

  private emit(type: 'connect' | 'disconnect', device: MockHidDevice): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener({ device });
    }
  }
}
