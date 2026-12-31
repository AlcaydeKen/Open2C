import { describe, expect, it } from 'vitest';
import {
  CHARGING_STATE_LABELS,
  DUALSENSE_INPUT_REPORT_LENGTH,
  DUALSENSE_OUTPUT_PAYLOAD_LENGTH,
  NEUTRAL_DUALSENSE_PREVIEW,
  buildDualSenseOutputPayload,
  buildNeutralDualSensePayload,
  isNeutralDualSensePreview,
  parseDualSenseFirmwareReport,
  parseDualSenseInputReport,
} from './dualsense';

function makeInputReport(): Uint8Array {
  const report = new Uint8Array(DUALSENSE_INPUT_REPORT_LENGTH);
  report[0] = 0x01;
  // Point 0: contact, id 5, x = 1000, y = 500.
  report[33] = 0x05;
  report[34] = 0xe8;
  report[35] = 0x43;
  report[36] = 0x1f;
  // Point 1: no contact, id 2.
  report[37] = 0x82;
  report[42] = 0x23;
  report[43] = 0x15;
  // Battery byte: high nibble 2 (full), low nibble 7 (70%).
  report[53] = (2 << 4) | 7;
  return report;
}

describe('DualSense input codec', () => {
  it('parses battery, touch points, and hardware trigger status from USB report 0x01', () => {
    const telemetry = parseDualSenseInputReport(makeInputReport());
    expect(telemetry).not.toBeNull();
    expect(telemetry?.battery).toEqual({ percent: 70, charging: 'full', powerSource: 'USB' });
    expect(CHARGING_STATE_LABELS.full).toBe('Full');
    expect(telemetry?.touchPoints[0]).toEqual({
      index: 0,
      id: 5,
      contact: true,
      x: 1000,
      y: 500,
    });
    expect(telemetry?.touchPoints[1]).toMatchObject({ index: 1, id: 2, contact: false });
    expect(telemetry?.triggerStatus.right).toEqual({ effectState: 2, stopPosition: 3 });
    expect(telemetry?.triggerStatus.left).toEqual({ effectState: 1, stopPosition: 5 });
  });

  it('maps charging states and rejects malformed or short reports', () => {
    const discharging = makeInputReport();
    discharging[53] = 0;
    expect(parseDualSenseInputReport(discharging)?.battery.charging).toBe('discharging');

    const charging = makeInputReport();
    charging[53] = (1 << 4) | 4;
    expect(parseDualSenseInputReport(charging)?.battery).toMatchObject({
      percent: 40,
      charging: 'charging',
    });

    const unknown = makeInputReport();
    unknown[53] = (9 << 4) | 10;
    expect(parseDualSenseInputReport(unknown)?.battery.charging).toBe('unknown');

    expect(parseDualSenseInputReport(new Uint8Array(10))).toBeNull();
    const wrongId = makeInputReport();
    wrongId[0] = 0x02;
    expect(parseDualSenseInputReport(wrongId)).toBeNull();
    const badLevel = makeInputReport();
    badLevel[53] = 11;
    expect(parseDualSenseInputReport(badLevel)).toBeNull();
  });

  it('reads the firmware feature report 0x20 as ASCII', () => {
    const bytes = Uint8Array.from([0x20, ...Array.from('DS-FW-1.0', (c) => c.charCodeAt(0)), 0]);
    expect(parseDualSenseFirmwareReport(bytes)).toBe('DS-FW-1.0');
    expect(parseDualSenseFirmwareReport(Uint8Array.from([0x20, 0]))).toBeNull();
    expect(parseDualSenseFirmwareReport(Uint8Array.from([0x01, 0x41]))).toBeNull();
  });
});

describe('DualSense volatile preview codec', () => {
  it('builds a fixed-length output payload with neutral audio and haptic fields', () => {
    const payload = buildDualSenseOutputPayload({
      lightbar: { r: 10, g: 20, b: 250 },
      playerLeds: true,
      rumble: { weak: 100, strong: 50 },
      leftTrigger: 'weapon',
      rightTrigger: 'feedback',
    });
    expect(payload).toHaveLength(DUALSENSE_OUTPUT_PAYLOAD_LENGTH);
    expect(payload[2]).toBe(255);
    expect(payload[3]).toBe(128);
    expect(Array.from(payload.slice(41, 44))).toEqual([10, 20, 250]);
    expect(payload[44]).toBe(0x01);
    // Trigger effect offsets: right at 11, left at 21.
    expect(payload[11]).toBe(0x01);
    expect(payload[21]).toBe(0x02);
    // Audio/speaker/haptics/microphone region stays zero.
    expect(Array.from(payload.slice(4, 11)).every((byte) => byte === 0)).toBe(true);
  });

  it('clamps out-of-range values and builds a neutral reset payload', () => {
    const clamped = buildDualSenseOutputPayload({
      lightbar: { r: 999, g: -4, b: Number.NaN },
      playerLeds: false,
      rumble: { weak: 250, strong: -10 },
      leftTrigger: 'off',
      rightTrigger: 'off',
    });
    expect(clamped[2]).toBe(255);
    expect(clamped[3]).toBe(0);
    expect(Array.from(clamped.slice(41, 44))).toEqual([255, 0, 0]);

    const neutral = buildNeutralDualSensePayload();
    expect(neutral).toHaveLength(DUALSENSE_OUTPUT_PAYLOAD_LENGTH);
    expect(neutral[2]).toBe(0);
    expect(neutral[3]).toBe(0);
    expect(neutral[11]).toBe(0);
    expect(neutral[21]).toBe(0);
    expect(neutral[44]).toBe(0);
    expect(isNeutralDualSensePreview(NEUTRAL_DUALSENSE_PREVIEW)).toBe(true);
    expect(
      isNeutralDualSensePreview({ ...NEUTRAL_DUALSENSE_PREVIEW, playerLeds: true }),
    ).toBe(false);
  });
});
