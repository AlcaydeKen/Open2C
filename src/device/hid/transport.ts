import { buildOutReportPayload } from '../protocol/codecs';
import { VENDOR_IN_REPORT_ID, VENDOR_OUT_REPORT_ID } from '../protocol/reports';

export interface InputReportEventLike {
  reportId: number;
  data: DataView;
}

export type InputReportListener = (event: InputReportEventLike) => void;

export type ProbeReportDirection = 'in' | 'out';

export interface ProbeReportEvent {
  direction: ProbeReportDirection;
  reportId: number;
  bytes: Uint8Array;
}

/** Optional read-only observer for probe traffic. Logging must never break a probe. */
export type ProbeReportObserver = (event: ProbeReportEvent) => void;

/** Minimal read-only device surface. A real HIDDevice satisfies this shape. */
export interface ProbeDevice {
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener(type: 'inputreport', listener: InputReportListener): void;
  removeEventListener(type: 'inputreport', listener: InputReportListener): void;
}

export interface ProbeOptions {
  timeoutMs?: number;
  replyReportId?: number;
  outputReportId?: number;
}

export interface ProbeResult {
  reply: Uint8Array | null;
}

export class ProbeTransport {
  private readonly device: ProbeDevice;
  private readonly onReport?: ProbeReportObserver;

  constructor(device: ProbeDevice, onReport?: ProbeReportObserver) {
    this.device = device;
    this.onReport = onReport;
  }

  private notify(event: ProbeReportEvent): void {
    if (!this.onReport) {
      return;
    }
    try {
      this.onReport(event);
    } catch {
      // Logging failures must not stop a probe.
    }
  }

  async open(): Promise<void> {
    await this.device.open();
  }

  async close(): Promise<void> {
    await this.device.close();
  }

  async sendProbe(command: Uint8Array, options: ProbeOptions = {}): Promise<ProbeResult> {
    const timeoutMs = options.timeoutMs ?? 500;
    const replyReportId = options.replyReportId ?? VENDOR_IN_REPORT_ID;
    const outputReportId = options.outputReportId ?? VENDOR_OUT_REPORT_ID;

    const replyPromise = new Promise<Uint8Array | null>((resolve) => {
      let settled = false;

      const listener: InputReportListener = (event) => {
        if (settled || event.reportId !== replyReportId) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener('inputreport', listener);
        const bytes = Uint8Array.from(
          new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength),
        );
        this.notify({ direction: 'in', reportId: event.reportId, bytes: bytes.slice() });
        resolve(bytes);
      };

      const timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        this.device.removeEventListener('inputreport', listener);
        resolve(null);
      }, timeoutMs);

      this.device.addEventListener('inputreport', listener);
    });

    const payload = buildOutReportPayload(command);
    this.notify({ direction: 'out', reportId: outputReportId, bytes: payload.slice() });
    await this.device.sendReport(outputReportId, payload);
    return { reply: await replyPromise };
  }
}
