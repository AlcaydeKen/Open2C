// Minimal WebHID types used in Phase 1 and Phase 2.

interface HIDReportInfo {
  readonly reportId: number;
  readonly items: readonly unknown[];
}

interface HIDCollectionInfo {
  readonly usagePage: number;
  readonly usage: number;
  readonly type: string;
  readonly children: readonly HIDCollectionInfo[];
  readonly inputReports: readonly HIDReportInfo[];
  readonly outputReports: readonly HIDReportInfo[];
  readonly featureReports: readonly HIDReportInfo[];
}

interface HIDDevice extends EventTarget {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly opened: boolean;
  readonly collections: readonly HIDCollectionInfo[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
}

interface HIDDeviceFilter {
  vendorId?: number;
  productId?: number;
  usagePage?: number;
  usage?: number;
}

interface HIDDeviceRequestOptions {
  filters: HIDDeviceFilter[];
}

type HIDConnectionEvent = { device: HIDDevice };
type HIDConnectionListener = (event: HIDConnectionEvent) => void;

interface HID {
  requestDevice(options: HIDDeviceRequestOptions): Promise<HIDDevice[]>;
  getDevices(): Promise<HIDDevice[]>;
  addEventListener(type: 'connect' | 'disconnect', listener: HIDConnectionListener): void;
  removeEventListener(type: 'connect' | 'disconnect', listener: HIDConnectionListener): void;
}

interface Navigator {
  readonly hid?: HID;
}
