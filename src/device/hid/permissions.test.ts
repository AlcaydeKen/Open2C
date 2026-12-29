import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockHidAdapter, MockHidDevice } from '../../test/mockHid';
import { V109_PRODUCT_ID, V109_VENDOR_ID } from '../../test/fixtures/v109';
import { EIGHTBITDO_VENDOR_ID } from '../protocol/reports';
import { getKnownDevices, requestSupportedDevices } from './permissions';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WebHID permissions', () => {
  it('requests only 8BitDo devices', async () => {
    const device = new MockHidDevice({ productId: V109_PRODUCT_ID, vendorId: V109_VENDOR_ID });
    const adapter = new MockHidAdapter([device]);
    vi.stubGlobal('navigator', { hid: adapter });

    const result = await requestSupportedDevices();

    expect(adapter.requestCalls).toBe(1);
    expect(adapter.lastFilters).toEqual([{ vendorId: EIGHTBITDO_VENDOR_ID }]);
    expect(result).toEqual([device]);
  });

  it('returns known devices and handles a missing WebHID API', async () => {
    const device = new MockHidDevice();
    const adapter = new MockHidAdapter([device]);
    vi.stubGlobal('navigator', { hid: adapter });
    expect(await getKnownDevices()).toEqual([device]);

    vi.stubGlobal('navigator', {});
    expect(await getKnownDevices()).toEqual([]);
    await expect(requestSupportedDevices()).rejects.toThrow('WebHID is not available');
  });
});
