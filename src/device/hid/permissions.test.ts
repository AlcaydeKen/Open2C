import { afterEach, describe, expect, it, vi } from 'vitest';
import { getWebHidRequestFilters } from '../drivers/registry';
import { MockHidAdapter, MockHidDevice } from '../../test/mockHid';
import { V109_PRODUCT_ID, V109_USAGE_PAGE, V109_VENDOR_ID } from '../../test/fixtures/v109';
import { EIGHTBITDO_VENDOR_ID } from '../protocol/reports';
import {
  classifyHidError,
  getKnownDevices,
  readUsagePages,
  requestSupportedDevices,
} from './permissions';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WebHID permissions', () => {
  it('requests registered driver and generic gamepad filters', async () => {
    const device = new MockHidDevice({ productId: V109_PRODUCT_ID, vendorId: V109_VENDOR_ID });
    const adapter = new MockHidAdapter([device]);
    vi.stubGlobal('navigator', { hid: adapter });

    const result = await requestSupportedDevices();

    expect(adapter.requestCalls).toBe(1);
    expect(adapter.lastFilters).toEqual([
      { vendorId: EIGHTBITDO_VENDOR_ID, usagePage: V109_USAGE_PAGE },
      { vendorId: EIGHTBITDO_VENDOR_ID, usagePage: 0xffa0 },
      { vendorId: 0x054c },
      { vendorId: 0x2dc8, productId: 0x3208, usagePage: 0x008c },
      { usagePage: 0x01, usage: 0x04 },
      { usagePage: 0x01, usage: 0x05 },
    ]);
    expect(adapter.lastFilters).toEqual(getWebHidRequestFilters());
    expect(result).toEqual([device]);
  });

  it('returns known devices and handles a missing WebHID API', async () => {
    const device = new MockHidDevice();
    const adapter = new MockHidAdapter([device]);
    vi.stubGlobal('navigator', { hid: adapter });
    expect(await getKnownDevices()).toEqual([device]);

    vi.stubGlobal('navigator', {});
    expect(await getKnownDevices()).toEqual([]);
    await expect(requestSupportedDevices()).rejects.toMatchObject({
      kind: 'unsupported',
      message: expect.stringContaining('WebHID is not available'),
    });
  });

  it('classifies a denied permission prompt', async () => {
    const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    const adapter = new MockHidAdapter([new MockHidDevice()], { requestError: denied });
    vi.stubGlobal('navigator', { hid: adapter });

    await expect(requestSupportedDevices()).rejects.toMatchObject({
      kind: 'denied',
      message: expect.stringContaining('denied'),
    });
  });

  it('classifies unknown request errors as failed', () => {
    expect(classifyHidError(new Error('boom')).kind).toBe('failed');
    expect(classifyHidError({ name: 'SecurityError' }).kind).toBe('denied');
    expect(classifyHidError({ name: 'NotSupportedError' }).kind).toBe('unsupported');
  });

  it('reads usage pages including nested collections', () => {
    const device = new MockHidDevice();
    expect(readUsagePages(device.collections)).toEqual([V109_USAGE_PAGE]);

    const nested = [
      {
        usagePage: 0xff7a,
        usage: 0x01,
        type: 'application',
        children: [
          {
            usagePage: 0x0001,
            usage: 0x04,
            type: 'application',
            children: [],
            inputReports: [],
            outputReports: [],
            featureReports: [],
          },
        ],
        inputReports: [],
        outputReports: [],
        featureReports: [],
      },
    ];
    expect(readUsagePages(nested)).toEqual([0x0001, 0xff7a]);
  });
});
