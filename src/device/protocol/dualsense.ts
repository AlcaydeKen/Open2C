/**
 * Sony DualSense USB protocol codec. Pure TypeScript, no DOM or React.
 * Protocol reference: hid-playstation and public community notes. Offsets are
 * pending G1 hardware capture in docs/specs/01-protocol.md.
 */

export const DUALSENSE_INPUT_REPORT_ID = 0x01;
export const DUALSENSE_OUTPUT_REPORT_ID = 0x02;
export const DUALSENSE_FEATURE_FIRMWARE_REPORT_ID = 0x20;

export const DUALSENSE_INPUT_REPORT_LENGTH = 64;
/** USB output report 0x02 data length after the report ID. */
export const DUALSENSE_OUTPUT_PAYLOAD_LENGTH = 47;

export const TOUCHPAD_WIDTH = 1920;
export const TOUCHPAD_HEIGHT = 1080;

export type DualSenseChargingState = 'discharging' | 'charging' | 'full' | 'unknown';

export const CHARGING_STATE_LABELS: Record<DualSenseChargingState, string> = {
  discharging: 'Discharging',
  charging: 'Charging',
  full: 'Full',
  unknown: 'Unknown',
};

export interface DualSenseBattery {
  percent: number;
  charging: DualSenseChargingState;
  powerSource: 'USB';
}

export interface DualSenseTouchPoint {
  index: number;
  id: number;
  contact: boolean;
  x: number;
  y: number;
}

export interface DualSenseTriggerStatus {
  effectState: number;
  stopPosition: number;
}

export interface DualSenseInputTelemetry {
  battery: DualSenseBattery;
  touchPoints: [DualSenseTouchPoint, DualSenseTouchPoint];
  triggerStatus: { left: DualSenseTriggerStatus; right: DualSenseTriggerStatus };
}

function chargingFromNibble(value: number): DualSenseChargingState {
  if (value === 0) {
    return 'discharging';
  }
  if (value === 1) {
    return 'charging';
  }
  if (value === 2) {
    return 'full';
  }
  return 'unknown';
}

function parseTouchPoint(bytes: Uint8Array, offset: number, index: number): DualSenseTouchPoint {
  const first = bytes[offset];
  const xLow = bytes[offset + 1];
  const xy = bytes[offset + 2];
  const yLow = bytes[offset + 3];
  const id = first & 0x7f;
  const contact = (first & 0x80) === 0;
  const rawX = ((xy & 0x0f) << 8) | xLow;
  const rawY = (yLow << 4) | (xy >> 4);
  return {
    index,
    id,
    contact,
    x: Math.max(0, Math.min(TOUCHPAD_WIDTH, rawX)),
    y: Math.max(0, Math.min(TOUCHPAD_HEIGHT, rawY)),
  };
}

/** Parses the 64-byte USB input report 0x01, including the report ID byte. */
export function parseDualSenseInputReport(report: Uint8Array): DualSenseInputTelemetry | null {
  if (!report || report.length < DUALSENSE_INPUT_REPORT_LENGTH) {
    return null;
  }
  if (report[0] !== DUALSENSE_INPUT_REPORT_ID) {
    return null;
  }
  const batteryByte = report[53];
  const level = batteryByte & 0x0f;
  if (level > 10) {
    return null;
  }
  const chargeNibble = (batteryByte >> 4) & 0x0f;
  const rightByte = report[42];
  const leftByte = report[43];
  return {
    battery: {
      percent: Math.min(100, level * 10),
      charging: chargingFromNibble(chargeNibble),
      powerSource: 'USB',
    },
    touchPoints: [
      parseTouchPoint(report, 33, 0),
      parseTouchPoint(report, 37, 1),
    ],
    triggerStatus: {
      right: { effectState: (rightByte >> 4) & 0x0f, stopPosition: rightByte & 0x0f },
      left: { effectState: (leftByte >> 4) & 0x0f, stopPosition: leftByte & 0x0f },
    },
  };
}

/** Parses the firmware feature report 0x20 (report ID included) as printable ASCII. */
export function parseDualSenseFirmwareReport(report: Uint8Array): string | null {
  if (!report || report.length < 2 || report[0] !== DUALSENSE_FEATURE_FIRMWARE_REPORT_ID) {
    return null;
  }
  let text = '';
  for (let index = 1; index < report.length && index <= 48; index += 1) {
    const byte = report[index];
    if (byte === 0) {
      break;
    }
    if (byte >= 0x20 && byte <= 0x7e) {
      text += String.fromCharCode(byte);
    }
  }
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export type DualSenseTriggerPreset = 'off' | 'feedback' | 'weapon';

export const DUAL_SENSE_TRIGGER_PRESETS: readonly DualSenseTriggerPreset[] = [
  'off',
  'feedback',
  'weapon',
];

export const TRIGGER_PRESET_LABELS: Record<DualSenseTriggerPreset, string> = {
  off: 'Off',
  feedback: 'Feedback',
  weapon: 'Weapon',
};

export interface DualSensePreview {
  lightbar: { r: number; g: number; b: number };
  playerLeds: boolean;
  rumble: { weak: number; strong: number };
  leftTrigger: DualSenseTriggerPreset;
  rightTrigger: DualSenseTriggerPreset;
}

export const NEUTRAL_DUALSENSE_PREVIEW: DualSensePreview = {
  lightbar: { r: 0, g: 0, b: 0 },
  playerLeds: false,
  rumble: { weak: 0, strong: 0 },
  leftTrigger: 'off',
  rightTrigger: 'off',
};

export function isNeutralDualSensePreview(preview: DualSensePreview): boolean {
  return (
    preview.lightbar.r === 0 &&
    preview.lightbar.g === 0 &&
    preview.lightbar.b === 0 &&
    !preview.playerLeds &&
    preview.rumble.weak === 0 &&
    preview.rumble.strong === 0 &&
    preview.leftTrigger === 'off' &&
    preview.rightTrigger === 'off'
  );
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(255, Math.round(value)));
}

function percentToByte(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return clampByte((Math.max(0, Math.min(100, value)) / 100) * 255);
}

const TRIGGER_RIGHT_OFFSET = 11;
const TRIGGER_LEFT_OFFSET = 21;
const TRIGGER_EFFECT_MODES: Record<DualSenseTriggerPreset, number> = {
  off: 0x00,
  feedback: 0x01,
  weapon: 0x02,
};

function writeTriggerEffect(payload: Uint8Array, offset: number, preset: DualSenseTriggerPreset) {
  if (offset + 10 > payload.length) {
    return;
  }
  payload[offset] = TRIGGER_EFFECT_MODES[preset];
  if (preset === 'feedback') {
    // Feedback effect: strength and start position.
    payload[offset + 1] = 0x08;
    payload[offset + 2] = 0x08;
  } else if (preset === 'weapon') {
    // Weapon effect: start and end positions (0-9) with strength 8.
    payload[offset + 1] = 0x02;
    payload[offset + 2] = 0x08;
    payload[offset + 3] = 0x08;
  }
}

/**
 * Builds a 47-byte payload for USB output report 0x02. The report ID is sent
 * separately by sendReport(0x02, payload). Audio, speaker, haptics, and
 * microphone fields stay zero. Always includes the neutral reset fields.
 */
export function buildDualSenseOutputPayload(preview: DualSensePreview): Uint8Array {
  const payload = new Uint8Array(DUALSENSE_OUTPUT_PAYLOAD_LENGTH);
  // Apply rumble, lightbar, player LEDs, and both trigger effects.
  payload[0] = 0x1f;
  payload[1] = 0x00;
  payload[2] = percentToByte(preview.rumble.weak);
  payload[3] = percentToByte(preview.rumble.strong);
  payload[41] = clampByte(preview.lightbar.r);
  payload[42] = clampByte(preview.lightbar.g);
  payload[43] = clampByte(preview.lightbar.b);
  payload[44] = preview.playerLeds ? 0x01 : 0x00;
  writeTriggerEffect(payload, TRIGGER_RIGHT_OFFSET, preview.rightTrigger);
  writeTriggerEffect(payload, TRIGGER_LEFT_OFFSET, preview.leftTrigger);
  return payload;
}

export function buildNeutralDualSensePayload(): Uint8Array {
  return buildDualSenseOutputPayload(NEUTRAL_DUALSENSE_PREVIEW);
}
