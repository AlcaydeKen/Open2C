import { describe, expect, it } from 'vitest';
import { createEmptySnapshot, type InputSnapshot } from './input';
import {
  appendGamepadLogEntry,
  appendHidLogEntry,
  buildReportLogExportFile,
  bytesToLogHex,
  createReportLogBuffer,
  HID_HEX_MAX_BYTES,
  REPORT_LOG_CAP,
  sameGamepadInput,
  summarizeGamepad,
} from './reportLog';

function makeSnapshot(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    ...createEmptySnapshot(),
    connected: true,
    leftStick: { x: 0.25, y: -0.5 },
    rightStick: { x: 0.75, y: 0.5 },
    leftTrigger: 0.1,
    rightTrigger: 0.9,
    sampledAt: 1234,
    deviceTimestamp: 99,
    ...overrides,
  };
}

describe('report log domain', () => {
  it('caps HID hex at 128 bytes and formats space-separated hex', () => {
    const bytes = Uint8Array.from({ length: 200 }, (_, index) => index);
    const hex = bytesToLogHex(bytes);
    expect(hex.split(' ')).toHaveLength(HID_HEX_MAX_BYTES);
    expect(hex.startsWith('00 01 02')).toBe(true);

    const buffer = appendHidLogEntry(createReportLogBuffer(), {
      at: '2026-12-30T10:00:00.000Z',
      direction: 'out',
      reportId: 0x81,
      bytes,
    });
    expect(buffer.entries).toHaveLength(1);
    const entry = buffer.entries[0];
    expect(entry.source).toBe('hid');
    if (entry.source === 'hid') {
      expect(entry.seq).toBe(1);
      expect(entry.direction).toBe('out');
      expect(entry.reportId).toBe(0x81);
      expect(entry.hex.split(' ')).toHaveLength(128);
    }
  });

  it('appends gamepad summaries and detects input changes', () => {
    const buffer = appendGamepadLogEntry(createReportLogBuffer(), {
      at: '2026-12-30T10:00:00.000Z',
      snapshot: makeSnapshot(),
    });
    const entry = buffer.entries[0];
    expect(entry).toMatchObject({
      seq: 1,
      source: 'gamepad',
      direction: 'in',
      buttons: [],
      leftStick: { x: 0.25, y: -0.5 },
      leftTrigger: 0.1,
      rightTrigger: 0.9,
      sampledAt: 1234,
      deviceTimestamp: 99,
    });

    const first = summarizeGamepad(makeSnapshot());
    const sameValues = summarizeGamepad(makeSnapshot({ sampledAt: 9999, deviceTimestamp: 111 }));
    expect(sameGamepadInput(first, sameValues)).toBe(true);
    expect(sameGamepadInput(null, first)).toBe(false);
    expect(
      sameGamepadInput(
        first,
        summarizeGamepad(makeSnapshot({ buttons: { ...createEmptySnapshot().buttons, a: true } })),
      ),
    ).toBe(false);
    expect(sameGamepadInput(first, summarizeGamepad(makeSnapshot({ leftTrigger: 0.2 })))).toBe(
      false,
    );
  });

  it('caps the buffer at 5000 entries, drops the oldest, and counts drops', () => {
    let buffer = createReportLogBuffer();
    const dummy = Uint8Array.from([1, 2]);
    for (let index = 0; index < REPORT_LOG_CAP + 3; index += 1) {
      buffer = appendHidLogEntry(buffer, {
        at: '2026-12-30T10:00:00.000Z',
        direction: 'in',
        reportId: 0x02,
        bytes: dummy,
      });
    }

    expect(REPORT_LOG_CAP).toBe(5000);
    expect(buffer.entries).toHaveLength(5000);
    expect(buffer.dropped).toBe(3);
    expect(buffer.entries[0].seq).toBe(4);
    expect(buffer.entries[buffer.entries.length - 1].seq).toBe(5003);
  });

  it('builds an export file with format, version, dropped count, and entries', () => {
    const buffer = appendHidLogEntry(createReportLogBuffer(), {
      at: '2026-12-30T10:00:00.000Z',
      direction: 'out',
      reportId: 0x81,
      bytes: Uint8Array.from([0x05, 0xc1]),
    });
    const file = buildReportLogExportFile(
      { ...buffer, dropped: 2 },
      new Date('2026-12-30T12:00:00.000Z'),
    );
    expect(file).toEqual({
      format: 'open2c-report-log',
      version: 1,
      exportedAt: '2026-12-30T12:00:00.000Z',
      dropped: 2,
      entries: [
        {
          seq: 1,
          at: '2026-12-30T10:00:00.000Z',
          source: 'hid',
          direction: 'out',
          reportId: 0x81,
          hex: '05 c1',
        },
      ],
    });
  });
});
