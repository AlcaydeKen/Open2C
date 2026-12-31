import { describe, expect, it } from 'vitest';
import type { DeviceManifestProbe } from '../../domain/manifests';
import { MockHidDevice } from '../../test/mockHid';
import { runManifestReadOnlyProbes } from './manifestProbes';

const PROBES: DeviceManifestProbe[] = [
  {
    id: 'identify',
    outputReportId: 0x81,
    commandHex: '05 00 21 01',
    inputReportId: 0x02,
    parser: 'u2c-identify',
    readOnly: true,
  },
];

describe('manifest read-only probe runner', () => {
  it('sends only allowlisted read-only probes and closes the device', async () => {
    const device = new MockHidDevice({
      replies: [{ reportId: 0x02, bytes: Uint8Array.from([0x22, 0x6d, 0x00]) }],
    });

    const results = await runManifestReadOnlyProbes(device, PROBES);

    expect(results).toEqual([
      {
        id: 'identify',
        requestHex: '81 05 00 21 01',
        replyHex: '22 6d 00',
      },
    ]);
    expect(device.openCalls).toBe(1);
    expect(device.closeCalls).toBe(1);
    expect(device.listenerCount()).toBe(0);
    expect(device.sentReports).toHaveLength(1);
    expect(device.sentReports[0]?.reportId).toBe(0x81);
    expect(Array.from(device.sentReports[0]!.payload.slice(0, 4))).toEqual([0x05, 0x00, 0x21, 0x01]);
  });

  it('ignores entries that are not readOnly and reports a missing reply', async () => {
    const device = new MockHidDevice({ reply: null });
    const unsafe = [
      ...PROBES,
      {
        id: 'read-only',
        outputReportId: 0x82,
        commandHex: 'ff 00',
        inputReportId: 0x02,
        parser: 'none',
        readOnly: false,
      } as unknown as DeviceManifestProbe,
    ];

    const results = await runManifestReadOnlyProbes(device, unsafe);

    expect(results).toHaveLength(1);
    expect(results[0]?.replyHex).toBeNull();
    expect(device.sentReports).toHaveLength(1);
  });

  it('uses the manifest report IDs and returns nothing when there are no probes', async () => {
    const device = new MockHidDevice({
      replies: [{ reportId: 0x03, bytes: Uint8Array.from([0xaa, 0xbb]) }],
    });
    const customProbes: DeviceManifestProbe[] = [
      {
        id: 'read-only',
        outputReportId: 0x09,
        commandHex: '01 02',
        inputReportId: 0x03,
        parser: 'hex-reply',
        readOnly: true,
      },
    ];

    const results = await runManifestReadOnlyProbes(device, customProbes);

    expect(device.sentReports[0]?.reportId).toBe(0x09);
    expect(results[0]?.replyHex).toBe('aa bb');
    expect(await runManifestReadOnlyProbes(device, [])).toEqual([]);
  });
});
