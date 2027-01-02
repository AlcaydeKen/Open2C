import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  V109_FIRMWARE_LABEL,
  V109_PRODUCT_ID,
  V109_PRODUCT_NAME,
  V109_REPLIES,
  V109_USAGE_PAGE,
  V109_VENDOR_ID,
} from '../test/fixtures/v109';
import { MockHidAdapter, MockHidDevice, type MockHidDeviceOptions } from '../test/mockHid';
import { VENDOR_OUT_REPORT_ID } from '../device/protocol/reports';
import {
  attachHidListeners,
  createInitialConnectionState,
  useConnectionStore,
} from './connectionStore';
import { useLogStore } from './logStore';

function stubHid(adapter: MockHidAdapter | null) {
  vi.stubGlobal('navigator', adapter ? { hid: adapter } : {});
}

function makeConnectedDevice(options: MockHidDeviceOptions = {}) {
  return new MockHidDevice({ replies: [...V109_REPLIES], ...options });
}

beforeEach(() => {
  useConnectionStore.setState(createInitialConnectionState());
});

afterEach(() => {
  useConnectionStore.getState().release();
  useLogStore.getState().setEnabled(false);
  vi.unstubAllGlobals();
});

describe('connectionStore', () => {
  it('marks the browser as unsupported when WebHID is missing', async () => {
    stubHid(null);

    await useConnectionStore.getState().init();

    expect(useConnectionStore.getState().status).toBe('unsupported');
    await useConnectionStore.getState().requestAndConnect();
    expect(useConnectionStore.getState().status).toBe('unsupported');
    expect(useConnectionStore.getState().error).toContain('WebHID is not available');
  });

  it('starts idle when no device is known', async () => {
    stubHid(new MockHidAdapter([]));

    await useConnectionStore.getState().init();

    expect(useConnectionStore.getState().status).toBe('idle');
    expect(useConnectionStore.getState().device).toBeNull();
  });

  it('lists a known device as waiting to connect and connects without a prompt', async () => {
    const device = makeConnectedDevice();
    const adapter = new MockHidAdapter([device]);
    stubHid(adapter);

    await useConnectionStore.getState().init();
    expect(useConnectionStore.getState().status).toBe('disconnected');
    expect(useConnectionStore.getState().device).toEqual({
      vendorId: V109_VENDOR_ID,
      productId: V109_PRODUCT_ID,
      productName: V109_PRODUCT_NAME,
      usagePages: [V109_USAGE_PAGE],
      driverId: '8bitdo-u2c',
      capabilityTier: 'vendor-read-only',
      driverLabel: '8BitDo Ultimate 2C',
      capabilityLabel: 'Vendor Read-Only Telemetry',
    });

    await useConnectionStore.getState().connectKnown();

    const state = useConnectionStore.getState();
    expect(state.status).toBe('connected');
    expect(state.error).toBeNull();
    expect(state.probes?.identify.firmwareLabel).toBe(V109_FIRMWARE_LABEL);
    expect(state.probes?.identify.firmwareByte).toBe(0x6d);
    expect(state.probes?.c1.matched).toBe(true);
    expect(adapter.requestCalls).toBe(0);
    expect(device.sentReports).toHaveLength(2);
    expect(device.sentReports.every((report) => report.reportId === VENDOR_OUT_REPORT_ID)).toBe(true);
    expect(device.opened).toBe(false);
  });

  it('forwards probe traffic to the report log when logging is enabled', async () => {
    const device = makeConnectedDevice();
    const adapter = new MockHidAdapter([device]);
    stubHid(adapter);
    useLogStore.getState().setEnabled(true);

    await useConnectionStore.getState().requestAndConnect();

    const hidEntries = useLogStore.getState().entries.filter((entry) => entry.source === 'hid');
    expect(hidEntries).toHaveLength(4);
    expect(hidEntries.map((entry) => entry.direction)).toEqual(['out', 'in', 'out', 'in']);
    expect(device.sentReports).toHaveLength(2);
    expect(device.opened).toBe(false);
    expect(useConnectionStore.getState().probes?.identify.firmwareLabel).toBe(V109_FIRMWARE_LABEL);
  });

  it('requests a device with the vendor filter and connects', async () => {
    const adapter = new MockHidAdapter([makeConnectedDevice()]);
    stubHid(adapter);

    await useConnectionStore.getState().requestAndConnect();

    const state = useConnectionStore.getState();
    expect(adapter.requestCalls).toBe(1);
    expect(adapter.lastFilters).toEqual([
      { vendorId: V109_VENDOR_ID, usagePage: V109_USAGE_PAGE },
      { vendorId: V109_VENDOR_ID, usagePage: 0xffa0 },
      { vendorId: 0x054c },
      { vendorId: 0x2dc8, productId: 0x3208, usagePage: 0x008c },
      { usagePage: 0x01, usage: 0x04 },
      { usagePage: 0x01, usage: 0x05 },
    ]);
    expect(state.status).toBe('connected');
    expect(state.probes?.identify.firmwareLabel).toBe(V109_FIRMWARE_LABEL);
  });

  it('connects a generic HID gamepad without opening it or sending probes', async () => {
    const generic = new MockHidDevice({
      vendorId: 0x1234,
      productId: 0x5678,
      productName: 'Generic USB Gamepad',
      collections: [
        {
          usagePage: 0x01,
          usage: 0x05,
          type: 'application',
          children: [],
          inputReports: [],
          outputReports: [],
          featureReports: [],
        },
      ],
    });
    const adapter = new MockHidAdapter([generic]);
    stubHid(adapter);

    await useConnectionStore.getState().requestAndConnect();

    const state = useConnectionStore.getState();
    expect(state.status).toBe('connected');
    expect(state.probes).toBeNull();
    expect(state.device?.driverId).toBe('universal-gamepad');
    expect(state.device?.capabilityTier).toBe('universal-gamepad');
    expect(state.device?.capabilityLabel).toBe('Universal Gamepad Fallback');
    expect(generic.openCalls).toBe(0);
    expect(generic.sentReports).toHaveLength(0);
    expect(generic.opened).toBe(false);
  });

  it('shows a clear error when permission is denied', async () => {
    const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    stubHid(new MockHidAdapter([makeConnectedDevice()], { requestError: denied }));

    await useConnectionStore.getState().requestAndConnect();

    const state = useConnectionStore.getState();
    expect(state.status).toBe('error');
    expect(state.error).toContain('Permission to use the controller was denied');
    expect(state.probes).toBeNull();
  });

  it('returns to idle and tells the user when the picker is closed with no device', async () => {
    stubHid(new MockHidAdapter([]));

    await useConnectionStore.getState().requestAndConnect();

    const state = useConnectionStore.getState();
    expect(state.status).toBe('idle');
    expect(state.error).toBe('No controller was selected.');
  });

  it('shows an error when the device cannot open', async () => {
    const device = makeConnectedDevice({ openError: new Error('busy') });
    stubHid(new MockHidAdapter([device]));

    await useConnectionStore.getState().requestAndConnect();

    const state = useConnectionStore.getState();
    expect(state.status).toBe('error');
    expect(state.error).toContain('could not open the controller');
    expect(state.probes).toBeNull();
  });

  it('disconnects and can reconnect without a new permission prompt', async () => {
    const adapter = new MockHidAdapter([makeConnectedDevice()]);
    stubHid(adapter);
    await useConnectionStore.getState().requestAndConnect();
    expect(useConnectionStore.getState().status).toBe('connected');

    await useConnectionStore.getState().disconnect();
    expect(useConnectionStore.getState().status).toBe('disconnected');
    expect(useConnectionStore.getState().probes).toBeNull();
    expect(useConnectionStore.getState().device).not.toBeNull();

    await useConnectionStore.getState().connectKnown();
    expect(useConnectionStore.getState().status).toBe('connected');
    expect(adapter.requestCalls).toBe(1);
  });

  it('handles device disconnect and connect events for matching devices only', async () => {
    const device = makeConnectedDevice();
    const other = makeConnectedDevice();
    const adapter = new MockHidAdapter([device]);
    stubHid(adapter);
    const detach = attachHidListeners();

    await useConnectionStore.getState().requestAndConnect();
    expect(useConnectionStore.getState().status).toBe('connected');

    adapter.emitDisconnect(other);
    expect(useConnectionStore.getState().status).toBe('connected');

    adapter.emitDisconnect(device);
    expect(useConnectionStore.getState().status).toBe('disconnected');
    expect(useConnectionStore.getState().probes).toBeNull();
    detach();
  });

  it('accepts a connect event for a supported device when idle', async () => {
    const device = makeConnectedDevice();
    const adapter = new MockHidAdapter([]);
    stubHid(adapter);
    const detach = attachHidListeners();
    await useConnectionStore.getState().init();

    adapter.emitConnect(new MockHidDevice({ vendorId: 0x1234 }));
    expect(useConnectionStore.getState().status).toBe('idle');

    adapter.emitConnect(device);
    expect(useConnectionStore.getState().status).toBe('disconnected');
    expect(useConnectionStore.getState().device?.productName).toBe(V109_PRODUCT_NAME);
    detach();
  });

  it('closes an open device and clears state on release', async () => {
    const device = makeConnectedDevice();
    stubHid(new MockHidAdapter([device]));
    await useConnectionStore.getState().requestAndConnect();
    device.opened = true;

    useConnectionStore.getState().release();

    expect(device.opened).toBe(false);
    expect(useConnectionStore.getState().device).toBeNull();
    expect(useConnectionStore.getState().error).toBeNull();
  });

  it('tracks multiple known controllers and switches the active device', async () => {
    const u2c = makeConnectedDevice();
    const generic = new MockHidDevice({
      vendorId: 0x1234,
      productId: 0x5678,
      productName: 'Generic USB Gamepad',
      collections: [
        {
          usagePage: 0x01,
          usage: 0x05,
          type: 'application',
          children: [],
          inputReports: [],
          outputReports: [],
          featureReports: [],
        },
      ],
    });
    stubHid(new MockHidAdapter([u2c, generic]));

    await useConnectionStore.getState().init();
    const tracked = useConnectionStore.getState().connectedDevices;
    expect(tracked).toHaveLength(2);
    expect(tracked.map((item) => item.driverId)).toEqual(['8bitdo-u2c', 'universal-gamepad']);
    expect(useConnectionStore.getState().activeDeviceKey).toBe(tracked[0]?.key);

    await useConnectionStore.getState().selectDevice(tracked[1]!.key);

    const state = useConnectionStore.getState();
    expect(state.status).toBe('connected');
    expect(state.device?.driverId).toBe('universal-gamepad');
    expect(state.device?.productName).toBe('Generic USB Gamepad');
    expect(state.activeDeviceKey).toBe(tracked[1]?.key);
    expect(generic.sentReports).toHaveLength(0);
    expect(state.connectedDevices).toHaveLength(2);
  });
});
