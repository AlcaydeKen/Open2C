/**
 * WebHID transport for Sony DualSense read-only telemetry and volatile preview.
 * All DualSense sendReport calls live here.
 */

import {
  buildDualSenseOutputPayload,
  buildNeutralDualSensePayload,
  parseDualSenseFirmwareReport,
  parseDualSenseInputReport,
  type DualSenseInputTelemetry,
  type DualSensePreview,
} from '../protocol/dualsense';

export interface DualSenseHidDevice {
  readonly opened?: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  getFeatureReport?(reportId: number): Promise<DataView>;
  addEventListener(type: 'inputreport', listener: (event: { reportId: number; data: DataView }) => void): void;
  removeEventListener(type: 'inputreport', listener: (event: { reportId: number; data: DataView }) => void): void;
}

export interface DualSenseSessionHandlers {
  onTelemetry: (telemetry: DualSenseInputTelemetry) => void;
  onFirmware: (firmware: string | null) => void;
  onError?: (message: string) => void;
}

export interface DualSenseSession {
  sendPreview(preview: DualSensePreview): Promise<void>;
  resetPreview(): Promise<void>;
  close(): Promise<void>;
}

const INPUT_REPORT_ID = 0x01;
const OUTPUT_REPORT_ID = 0x02;
const FEATURE_FIRMWARE_REPORT_ID = 0x20;

/** Opens a DualSense read-only telemetry session. Never persists configuration. */
export async function startDualSenseSession(
  device: DualSenseHidDevice,
  handlers: DualSenseSessionHandlers,
): Promise<DualSenseSession> {
  let openedHere = false;
  if (!device.opened) {
    await device.open();
    openedHere = true;
  }
  let previewActive = false;
  let closed = false;

  const listener = (event: { reportId: number; data: DataView }) => {
    if (event.reportId !== INPUT_REPORT_ID) {
      return;
    }
    const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
    // Parser expects the report ID byte at offset 0, like captured USB fixtures.
    const full = new Uint8Array(data.length + 1);
    full[0] = event.reportId;
    full.set(data, 1);
    const parsed = parseDualSenseInputReport(full);
    if (parsed) {
      handlers.onTelemetry(parsed);
    }
  };
  device.addEventListener('inputreport', listener);

  try {
    if (typeof device.getFeatureReport === 'function') {
      const report = await device.getFeatureReport(FEATURE_FIRMWARE_REPORT_ID);
      const bytes = new Uint8Array(report.buffer, report.byteOffset, report.byteLength);
      const full = new Uint8Array(bytes.length + 1);
      full[0] = FEATURE_FIRMWARE_REPORT_ID;
      full.set(bytes, 1);
      handlers.onFirmware(parseDualSenseFirmwareReport(full));
    } else {
      handlers.onFirmware(null);
    }
  } catch {
    handlers.onFirmware(null);
  }

  const send = async (payload: Uint8Array) => {
    const copy = new Uint8Array(payload.byteLength);
    copy.set(payload);
    await device.sendReport(OUTPUT_REPORT_ID, copy.buffer);
  };

  return {
    async sendPreview(preview) {
      if (closed) {
        return;
      }
      await send(buildDualSenseOutputPayload(preview));
      previewActive = true;
    },
    async resetPreview() {
      if (closed && !previewActive) {
        return;
      }
      if (!previewActive) {
        return;
      }
      try {
        await send(buildNeutralDualSensePayload());
      } catch (error) {
        handlers.onError?.(error instanceof Error ? error.message : 'Neutral report failed.');
      }
      previewActive = false;
    },
    async close() {
      if (closed) {
        return;
      }
      closed = true;
      device.removeEventListener('inputreport', listener);
      if (previewActive) {
        try {
          const neutral = buildNeutralDualSensePayload();
          const copy = new Uint8Array(neutral.byteLength);
          copy.set(neutral);
          await device.sendReport(OUTPUT_REPORT_ID, copy.buffer);
        } catch {
          // The device may already be gone.
        }
        previewActive = false;
      }
      if (openedHere && device.opened) {
        try {
          await device.close();
        } catch {
          // The device may already be gone.
        }
      }
    },
  };
}
