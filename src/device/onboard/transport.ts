/**
 * HID transport for Ultimate 2 config commands. All sendReport calls for onboard
 * writes live here. Pure codecs live in device/protocol/ultimate2.ts.
 */

import type { InputReportListener, ProbeDevice } from '../hid/transport';
import {
  U2_CMD_COMMIT_FLASH,
  U2_CMD_PAUSE_INPUT,
  U2_CMD_READ_CONFIG,
  U2_CMD_RESUME_INPUT,
  U2_CMD_WRITE_CONFIG,
  U2_CONFIG_RECORD_LENGTH,
  U2_IN_REPORT_ID,
  U2_OUT_REPORT_ID,
  buildUltimate2Request,
  crc16Modbus,
  parseUltimate2Reply,
  type Ultimate2Reply,
} from '../protocol/ultimate2';
import type { OnboardTransport } from './types';

export interface OnboardHidDevice extends ProbeDevice {
  readonly opened?: boolean;
  addEventListener(type: 'inputreport', listener: InputReportListener): void;
  removeEventListener(type: 'inputreport', listener: InputReportListener): void;
}

interface RequestOptions {
  command: number;
  sub?: number;
  total?: number;
  offset?: number;
  data?: Uint8Array;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 500;

/** Reads the complete config record with read-config commands across chunks. */
export class Ultimate2HidTransport implements OnboardTransport {
  private readonly device: OnboardHidDevice;
  private recordLength = U2_CONFIG_RECORD_LENGTH;
  private openedByTransport = false;

  constructor(device: OnboardHidDevice) {
    this.device = device;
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

  private async request(options: RequestOptions): Promise<Ultimate2Reply> {
    await this.ensureOpen();
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const payload = buildUltimate2Request({
      command: options.command,
      sub: options.sub,
      total: options.total,
      offset: options.offset,
      data: options.data,
    });
    const reply = await new Promise<Ultimate2Reply>((resolve, reject) => {
      let settled = false;
      const finish = (value: Ultimate2Reply | Error) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        this.device.removeEventListener('inputreport', listener);
        if (value instanceof Error) {
          reject(value);
        } else {
          resolve(value);
        }
      };
      const listener: InputReportListener = (event) => {
        if (event.reportId !== U2_IN_REPORT_ID) {
          return;
        }
        const bytes = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
        const parsed = parseUltimate2Reply(bytes);
        if (!parsed) {
          return;
        }
        if (parsed.command !== options.command || !parsed.crcValid) {
          return;
        }
        finish(parsed);
      };
      const timer = setTimeout(
        () => finish(new Error('The controller did not answer the config command.')),
        timeoutMs,
      );
      this.device.addEventListener('inputreport', listener);
      void this.device
        .sendReport(U2_OUT_REPORT_ID, payload.slice().buffer as ArrayBuffer)
        .catch((error: unknown) => {
          finish(error instanceof Error ? error : new Error('Config report send failed.'));
        });
    });
    return reply;
  }

  async readRecord(): Promise<Uint8Array> {
    const total = this.recordLength;
    const record = new Uint8Array(total);
    let offset = 0;
    let guard = 0;
    while (offset < total) {
      if (guard > 512) {
        throw new Error('Config read exceeded the transfer cap.');
      }
      guard += 1;
      const reply = await this.request({
        command: U2_CMD_READ_CONFIG,
        total,
        offset,
      });
      if (reply.data.length === 0) {
        throw new Error('Config read returned no data.');
      }
      const end = Math.min(total, offset + reply.data.length);
      record.set(reply.data.slice(0, end - offset), offset);
      offset = end;
    }
    return record;
  }

  async writeChunk(offset: number, data: Uint8Array): Promise<void> {
    await this.request({
      command: U2_CMD_WRITE_CONFIG,
      total: this.recordLength,
      offset,
      data,
    });
  }

  async commit(): Promise<void> {
    await this.request({ command: U2_CMD_COMMIT_FLASH, total: this.recordLength });
  }

  async pauseInput(): Promise<void> {
    await this.request({ command: U2_CMD_PAUSE_INPUT });
  }

  async resumeInput(): Promise<void> {
    await this.request({ command: U2_CMD_RESUME_INPUT });
  }
}

/** Small helper for tests and mock transports. */
export function crcForChunk(data: Uint8Array): number {
  return crc16Modbus(data);
}
