/** Pure report log types, capped buffer helpers, and export builder. */
import { BUTTON_IDS, type ButtonId, type InputSnapshot, type StickPosition } from './input';

export const REPORT_LOG_CAP = 5000;
export const HID_HEX_MAX_BYTES = 128;
export const REPORT_LOG_FORMAT = 'open2c-report-log';
export const REPORT_LOG_VERSION = 1;

export type LogSource = 'hid' | 'gamepad';
export type LogDirection = 'in' | 'out';

export interface HidLogEntry {
  seq: number;
  at: string;
  source: 'hid';
  direction: LogDirection;
  reportId: number;
  hex: string;
}

export interface GamepadSnapshotSummary {
  buttons: ButtonId[];
  leftStick: StickPosition;
  rightStick: StickPosition;
  leftTrigger: number;
  rightTrigger: number;
  sampledAt: number;
  deviceTimestamp: number;
}

export interface GamepadLogEntry extends GamepadSnapshotSummary {
  seq: number;
  at: string;
  source: 'gamepad';
  direction: 'in';
}

export type ReportLogEntry = HidLogEntry | GamepadLogEntry;

export interface ReportLogBuffer {
  entries: ReportLogEntry[];
  dropped: number;
  nextSeq: number;
}

export interface ReportLogExportFile {
  format: typeof REPORT_LOG_FORMAT;
  version: typeof REPORT_LOG_VERSION;
  exportedAt: string;
  dropped: number;
  entries: ReportLogEntry[];
}

export function createReportLogBuffer(): ReportLogBuffer {
  return { entries: [], dropped: 0, nextSeq: 1 };
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Formats bytes as space-separated hex, capped at 128 bytes by default. */
export function bytesToLogHex(bytes: Uint8Array, maxBytes = HID_HEX_MAX_BYTES): string {
  const limit = Math.min(bytes.length, Math.max(0, maxBytes));
  const parts: string[] = [];
  for (let index = 0; index < limit; index += 1) {
    parts.push(bytes[index].toString(16).padStart(2, '0'));
  }
  return parts.join(' ');
}

function pushEntry(buffer: ReportLogBuffer, entry: ReportLogEntry, cap: number): ReportLogBuffer {
  const limit = Math.max(1, cap);
  const entries = buffer.entries.slice();
  entries.push(entry);
  let dropped = buffer.dropped;
  while (entries.length > limit) {
    entries.shift();
    dropped += 1;
  }
  return { entries, dropped, nextSeq: buffer.nextSeq + 1 };
}

export function appendHidLogEntry(
  buffer: ReportLogBuffer,
  input: { at: string; direction: LogDirection; reportId: number; bytes: Uint8Array },
  cap = REPORT_LOG_CAP,
): ReportLogBuffer {
  const entry: HidLogEntry = {
    seq: buffer.nextSeq,
    at: input.at,
    source: 'hid',
    direction: input.direction,
    reportId: safeNumber(input.reportId),
    hex: bytesToLogHex(input.bytes),
  };
  return pushEntry(buffer, entry, cap);
}

export function summarizeGamepad(snapshot: InputSnapshot): GamepadSnapshotSummary {
  return {
    buttons: BUTTON_IDS.filter((id) => snapshot.buttons[id]),
    leftStick: {
      x: safeNumber(snapshot.leftStick.x),
      y: safeNumber(snapshot.leftStick.y),
    },
    rightStick: {
      x: safeNumber(snapshot.rightStick.x),
      y: safeNumber(snapshot.rightStick.y),
    },
    leftTrigger: safeNumber(snapshot.leftTrigger),
    rightTrigger: safeNumber(snapshot.rightTrigger),
    sampledAt: safeNumber(snapshot.sampledAt),
    deviceTimestamp: safeNumber(snapshot.deviceTimestamp),
  };
}

/** True when the input values match. Timestamps do not count as a change. */
export function sameGamepadInput(
  left: GamepadSnapshotSummary | null | undefined,
  right: GamepadSnapshotSummary,
): boolean {
  if (!left) {
    return false;
  }
  return (
    left.buttons.length === right.buttons.length &&
    left.buttons.every((button, index) => button === right.buttons[index]) &&
    left.leftStick.x === right.leftStick.x &&
    left.leftStick.y === right.leftStick.y &&
    left.rightStick.x === right.rightStick.x &&
    left.rightStick.y === right.rightStick.y &&
    left.leftTrigger === right.leftTrigger &&
    left.rightTrigger === right.rightTrigger
  );
}

export function appendGamepadLogEntry(
  buffer: ReportLogBuffer,
  input: { at: string; snapshot: InputSnapshot },
  cap = REPORT_LOG_CAP,
): ReportLogBuffer {
  const summary = summarizeGamepad(input.snapshot);
  const entry: GamepadLogEntry = {
    seq: buffer.nextSeq,
    at: input.at,
    source: 'gamepad',
    direction: 'in',
    ...summary,
  };
  return pushEntry(buffer, entry, cap);
}

export function buildReportLogExportFile(
  buffer: Pick<ReportLogBuffer, 'entries' | 'dropped'>,
  now = new Date(),
): ReportLogExportFile {
  return {
    format: REPORT_LOG_FORMAT,
    version: REPORT_LOG_VERSION,
    exportedAt: now.toISOString(),
    dropped: buffer.dropped,
    entries: buffer.entries.map((entry) => ({
      ...entry,
      ...(entry.source === 'gamepad'
        ? {
            buttons: entry.buttons.slice(),
            leftStick: { ...entry.leftStick },
            rightStick: { ...entry.rightStick },
          }
        : {}),
    })),
  };
}
