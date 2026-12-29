import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockHidAdapter, MockHidDevice } from '../../test/mockHid';
import { V109_PRODUCT_ID, V109_USAGE_PAGE, V109_VENDOR_ID } from '../../test/fixtures/v109';
import { EIGHTBITDO_VENDOR_ID } from '../protocol/reports';
import {
  classifyHidError,
  getKnownDevices,
  isSupportedController,
  readUsagePages,
  requestSupportedDevices,
} from './permissions';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WebHID permissions', () => {
  it('requests only 8BitDo devices on the vendor usage page', async () => {
    const device = new MockHidDevice({ productId: V109_PRODUCT_ID, vendorId: V109_VENDOR_ID });
    const adapter = new MockHidAdapter([device]);
    vi.stubGlobal('navigator', { hid: adapter });

    const result = await requestSupportedDevices();

    expect(adapter.requestCalls).toBe(1);
    expect(adapter.lastFilters).toEqual([
      { vendorId: EIGHTBITDO_VENDOR_ID, usagePage: V109_USAGE_PAGE },
    ]);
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

  it('reads usage pages and matches supported controllers', () => {
    const device = new MockHidDevice();
    expect(readUsagePages(device.collections)).toEqual([V109_USAGE_PAGE]);
    expect(isSupportedController(device)).toBe(true);

    expect(isSupportedController(new MockHidDevice({ vendorId: 0x1234 }))).toBe(false);
    expect(
      isSupportedController(new MockHidDevice({ collections: [] })),
    ).toBe(false);
  });
});
