import { buildOutReportPayload } from '../protocol/codecs';
import { VENDOR_IN_REPORT_ID, VENDOR_OUT_REPORT_ID } from '../protocol/reports';

export interface InputReportEventLike {
  reportId: number;
  data: DataView;
}

export type InputReportListener = (event: InputReportEventLike) => void;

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
}

export interface ProbeResult {
  reply: Uint8Array | null;
}

export class ProbeTransport {
  private readonly device: ProbeDevice;

  constructor(device: ProbeDevice) {
    this.device = device;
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

    const replyPromise = new Promise<Uint8Array | null>((resolve) => {
      let settled = false;

      const listener: InputReportListener = (event) => {
        if (settled || event.reportId !== replyReportId) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener('inputreport', listener);
        resolve(
          Uint8Array.from(
            new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength),
          ),
        );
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

    await this.device.sendReport(VENDOR_OUT_REPORT_ID, buildOutReportPayload(command));
    return { reply: await replyPromise };
  }
}
