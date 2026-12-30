import { describe, expect, it } from 'vitest';
import { bytesToHex } from '../protocol/codecs';
import { IDENTIFY_COMMAND, VENDOR_OUT_REPORT_ID } from '../protocol/reports';
import { MockHidDevice } from '../../test/mockHid';
import { V109_IDENTIFY_REPLY_HEX } from '../../test/fixtures/v109';
import { ProbeTransport, type ProbeReportEvent } from './transport';

describe('ProbeTransport', () => {
  it('opens, sends the identify probe, and returns the matching reply', async () => {
    const device = new MockHidDevice({
      reply: { reportId: 0x02, bytes: Uint8Array.from([0x22, 0x6d, 0, 0, 0, 0x1b, 0x30, 0x01]) },
    });
    const transport = new ProbeTransport(device);

    await transport.open();
    const result = await transport.sendProbe(IDENTIFY_COMMAND, { timeoutMs: 50 });

    expect(device.opened).toBe(true);
    expect(device.sentReports).toHaveLength(1);
    expect(device.sentReports[0].reportId).toBe(VENDOR_OUT_REPORT_ID);
    expect(device.sentReports[0].payload).toHaveLength(63);
    expect(Array.from(device.sentReports[0].payload.slice(0, 4))).toEqual([0x05, 0x00, 0x21, 0x01]);
    expect(result.reply).not.toBeNull();
    expect(bytesToHex(result.reply ?? new Uint8Array())).toBe(V109_IDENTIFY_REPLY_HEX);
    expect(device.listenerCount()).toBe(0);

    await transport.close();
    expect(device.opened).toBe(false);
  });

  it('notifies an optional report observer for outgoing and incoming probe traffic', async () => {
    const replyBytes = Uint8Array.from([0x22, 0x6d, 0, 0, 0, 0x1b, 0x30, 0x01]);
    const device = new MockHidDevice({ reply: { reportId: 0x02, bytes: replyBytes } });
    const events: ProbeReportEvent[] = [];
    const transport = new ProbeTransport(device, (event) => events.push(event));

    await transport.open();
    await transport.sendProbe(IDENTIFY_COMMAND, { timeoutMs: 50 });
    await transport.close();

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ direction: 'out', reportId: VENDOR_OUT_REPORT_ID });
    expect(events[0].bytes).toHaveLength(63);
    expect(Array.from(events[0].bytes.slice(0, 4))).toEqual([0x05, 0x00, 0x21, 0x01]);
    expect(events[1]).toMatchObject({ direction: 'in', reportId: 0x02 });
    expect(Array.from(events[1].bytes)).toEqual(Array.from(replyBytes));
  });

  it('still completes the probe when the observer throws', async () => {
    const device = new MockHidDevice({
      reply: { reportId: 0x02, bytes: Uint8Array.from([0x22, 0x6d]) },
    });
    const transport = new ProbeTransport(device, () => {
      throw new Error('observer failed');
    });

    await transport.open();
    const result = await transport.sendProbe(IDENTIFY_COMMAND, { timeoutMs: 50 });

    expect(result.reply).not.toBeNull();
    expect(device.sentReports).toHaveLength(1);
  });

  it('returns a null reply when the device times out', async () => {
    const device = new MockHidDevice();
    const transport = new ProbeTransport(device);

    await transport.open();
    const result = await transport.sendProbe(IDENTIFY_COMMAND, { timeoutMs: 10 });

    expect(result.reply).toBeNull();
    expect(device.listenerCount()).toBe(0);
  });
});
