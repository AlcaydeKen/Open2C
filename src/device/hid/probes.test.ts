import { describe, expect, it } from 'vitest';
import { MockHidDevice } from '../../test/mockHid';
import {
  V109_C1_REPLY,
  V109_C1_REPLY_BYTES,
  V109_FIRMWARE_BYTE,
  V109_FIRMWARE_LABEL,
  V109_IDENTIFY_REPLY,
  V109_IDENTIFY_REPLY_HEX,
  V109_REPLIES,
} from '../../test/fixtures/v109';
import { bytesToHex } from '../protocol/codecs';
import { VENDOR_OUT_REPORT_ID } from '../protocol/reports';
import { runReadOnlyProbes } from './probes';
import type { ProbeReportEvent } from './transport';

describe('runReadOnlyProbes', () => {
  it('runs identify then c1 and reports firmware v1.09', async () => {
    const device = new MockHidDevice({ replies: [...V109_REPLIES] });

    const result = await runReadOnlyProbes(device, { timeoutMs: 50 });

    expect(result.identify.requestHex).toBe('81 05 00 21 01');
    expect(result.identify.replyHex).toBe(V109_IDENTIFY_REPLY_HEX);
    expect(result.identify.firmwareByte).toBe(V109_FIRMWARE_BYTE);
    expect(result.identify.firmwareLabel).toBe(V109_FIRMWARE_LABEL);

    expect(result.c1.requestHex).toBe('81 05 c1 00');
    expect(result.c1.replyHex).toBe(bytesToHex(V109_C1_REPLY_BYTES));
    expect(result.c1.matched).toBe(true);

    expect(device.openCalls).toBe(1);
    expect(device.closeCalls).toBe(1);
    expect(device.opened).toBe(false);
    expect(device.sentReports).toHaveLength(2);
    expect(device.sentReports.every((report) => report.reportId === VENDOR_OUT_REPORT_ID)).toBe(
      true,
    );
    expect(Array.from(device.sentReports[0].payload.slice(0, 4))).toEqual([0x05, 0x00, 0x21, 0x01]);
    expect(Array.from(device.sentReports[1].payload.slice(0, 3))).toEqual([0x05, 0xc1, 0x00]);
  });

  it('marks a missing identify reply as a timeout and still runs c1', async () => {
    const device = new MockHidDevice({ replies: [null, V109_C1_REPLY] });

    const result = await runReadOnlyProbes(device, { timeoutMs: 10 });

    expect(result.identify.replyHex).toBeNull();
    expect(result.identify.firmwareByte).toBeNull();
    expect(result.identify.firmwareLabel).toBeNull();
    expect(result.c1.matched).toBe(true);
    expect(device.closeCalls).toBe(1);
  });

  it('marks a missing c1 reply as a timeout', async () => {
    const device = new MockHidDevice({ replies: [V109_IDENTIFY_REPLY, null] });

    const result = await runReadOnlyProbes(device, { timeoutMs: 10 });

    expect(result.identify.firmwareLabel).toBe(V109_FIRMWARE_LABEL);
    expect(result.c1.replyHex).toBeNull();
    expect(result.c1.matched).toBe(false);
    expect(device.closeCalls).toBe(1);
  });

  it('handles a short identify reply and a c1 reply with the wrong suffix', async () => {
    const wrongC1 = Uint8Array.from(V109_C1_REPLY_BYTES);
    wrongC1[wrongC1.length - 1] = 0xff;
    const device = new MockHidDevice({
      replies: [
        { reportId: 0x02, bytes: Uint8Array.from([0x22]) },
        { reportId: 0x02, bytes: wrongC1 },
      ],
    });

    const result = await runReadOnlyProbes(device, { timeoutMs: 50 });

    expect(result.identify.replyHex).toBe('22');
    expect(result.identify.firmwareByte).toBeNull();
    expect(result.c1.matched).toBe(false);
  });

  it('passes probe traffic to the optional report observer without extra sends', async () => {
    const device = new MockHidDevice({ replies: [...V109_REPLIES] });
    const events: ProbeReportEvent[] = [];

    await runReadOnlyProbes(device, { timeoutMs: 50, onReport: (event) => events.push(event) });

    expect(events.map((event) => `${event.direction}:${event.reportId}`)).toEqual([
      'out:129',
      'in:2',
      'out:129',
      'in:2',
    ]);
    expect(device.sentReports).toHaveLength(2);
  });

  it('closes nothing and rejects when the device cannot open', async () => {
    const device = new MockHidDevice({ openError: new Error('busy') });

    await expect(runReadOnlyProbes(device, { timeoutMs: 10 })).rejects.toThrow('busy');
    expect(device.openCalls).toBe(1);
    expect(device.closeCalls).toBe(0);
    expect(device.sentReports).toHaveLength(0);
  });
});
