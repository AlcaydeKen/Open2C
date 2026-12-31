import { create } from 'zustand';
import {
  detectControllerCapabilities,
  getDriverById,
  isKnownOrGenericHidDevice,
} from '../device/drivers/registry';
import type { CapabilityTier, HidIdentity } from '../device/drivers/types';
import {
  classifyHidError,
  getKnownDevices,
  isWebHidSupported,
  readUsagePages,
  requestSupportedDevices,
} from '../device/hid/permissions';
import { runReadOnlyProbes, type DeviceProbeResults } from '../device/hid/probes';
import type { ProbeDevice } from '../device/hid/transport';
import { useLogStore } from './logStore';

export type ConnectionStatus =
  | 'unsupported'
  | 'idle'
  | 'requesting'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface DeviceInfo {
  vendorId: number;
  productId: number;
  productName: string;
  usagePages: number[];
  driverId?: string;
  capabilityTier?: CapabilityTier;
  driverLabel?: string;
  capabilityLabel?: string;
  inputHint?: string;
}

export interface ConnectionState {
  status: ConnectionStatus;
  device: DeviceInfo | null;
  probes: DeviceProbeResults | null;
  error: string | null;
  init: () => Promise<void>;
  requestAndConnect: () => Promise<void>;
  connectKnown: () => Promise<void>;
  disconnect: () => Promise<void>;
  release: () => void;
  handleDisconnectEvent: (device: HIDDevice) => void;
  handleConnectEvent: (device: HIDDevice) => void;
}

/** The device we have permission for and can reconnect to. Kept out of React state. */
let activeDevice: HIDDevice | null = null;
/** Guards against stale probe results after a disconnect or a new connect. */
let sessionToken = 0;

/** Pure mapping from a WebHID device to detection evidence. No device access. */
export function hidIdentityFromDevice(
  device: Pick<HIDDevice, 'vendorId' | 'productId' | 'productName' | 'collections'> & {
    reportMap?: ArrayBuffer | ArrayBufferView | null;
  },
): HidIdentity {
  return {
    vendorId: device.vendorId,
    productId: device.productId,
    productName: device.productName || 'HID device',
    collections: device.collections ?? [],
    reportMap: device.reportMap ?? null,
  };
}

export function readDeviceInfo(device: HIDDevice): DeviceInfo {
  const identity = hidIdentityFromDevice(
    device as HIDDevice & { reportMap?: ArrayBuffer | ArrayBufferView | null },
  );
  const capabilities = detectControllerCapabilities({ hid: identity });
  return {
    vendorId: device.vendorId,
    productId: device.productId,
    productName: device.productName || 'HID device',
    usagePages: readUsagePages(device.collections ?? []),
    driverId: capabilities.driverId,
    capabilityTier: capabilities.tier,
    driverLabel: capabilities.label,
    capabilityLabel: capabilities.tierLabel,
    ...(capabilities.inputHint ? { inputHint: capabilities.inputHint } : {}),
  };
}

export function createInitialConnectionState(): Pick<
  ConnectionState,
  'status' | 'device' | 'probes' | 'error'
> {
  return { status: 'idle', device: null, probes: null, error: null };
}

/** Closes the active device if it is open. Safe to call at any time. */
async function closeActiveDevice(): Promise<void> {
  const device = activeDevice;
  if (device?.opened) {
    try {
      await device.close();
    } catch {
      // The device may already be gone.
    }
  }
}

function isAcceptedHidDevice(device: HIDDevice): boolean {
  return isKnownOrGenericHidDevice({
    hid: hidIdentityFromDevice(
      device as HIDDevice & { reportMap?: ArrayBuffer | ArrayBufferView | null },
    ),
  });
}

export const useConnectionStore = create<ConnectionState>((set, get) => {
  const connectTo = async (device: HIDDevice): Promise<void> => {
    activeDevice = device;
    const token = ++sessionToken;
    const info = readDeviceInfo(device);
    set({ device: info, status: 'connecting', probes: null, error: null });

    // Only drivers that declare approved read-only probes open the device.
    const driver = info.driverId ? getDriverById(info.driverId) : null;
    if (!driver?.capabilities.readOnlyProbes) {
      if (token === sessionToken) {
        set({ status: 'connected', probes: null });
      }
      return;
    }

    try {
      const probes = await runReadOnlyProbes(device as unknown as ProbeDevice, {
        onReport: (event) =>
          useLogStore
            .getState()
            .recordHidReport(event.direction, event.reportId, event.bytes),
      });
      if (token !== sessionToken) {
        return;
      }
      set({ status: 'connected', probes });
    } catch (error) {
      if (token !== sessionToken) {
        return;
      }
      const hidError = classifyHidError(error);
      set({
        status: hidError.kind === 'unsupported' ? 'unsupported' : 'error',
        error: hidError.message,
      });
    }
  };

  return {
    ...createInitialConnectionState(),

    init: async () => {
      if (!isWebHidSupported()) {
        set({ ...createInitialConnectionState(), status: 'unsupported' });
        return;
      }
      const devices = await getKnownDevices();
      const current = get().status;
      if (current !== 'idle' && current !== 'unsupported') {
        return;
      }
      const known = devices.find(isAcceptedHidDevice);
      if (known) {
        activeDevice = known;
        set({ device: readDeviceInfo(known), status: 'disconnected', error: null });
      } else {
        set({ status: 'idle' });
      }
    },

    requestAndConnect: async () => {
      set({ status: 'requesting', error: null });
      try {
        const devices = await requestSupportedDevices();
        if (devices.length === 0) {
          set({
            status: activeDevice ? 'disconnected' : 'idle',
            error: 'No controller was selected.',
          });
          return;
        }
        const chosen = devices.find(isAcceptedHidDevice) ?? devices[0];
        await connectTo(chosen);
      } catch (error) {
        const hidError = classifyHidError(error);
        set({
          status: hidError.kind === 'unsupported' ? 'unsupported' : 'error',
          error: hidError.message,
        });
      }
    },

    connectKnown: async () => {
      if (!activeDevice) {
        return;
      }
      await connectTo(activeDevice);
    },

    disconnect: async () => {
      sessionToken += 1;
      await closeActiveDevice();
      set({
        status: activeDevice ? 'disconnected' : 'idle',
        probes: null,
        error: null,
      });
    },

    release: () => {
      sessionToken += 1;
      void closeActiveDevice();
      activeDevice = null;
      set({
        ...createInitialConnectionState(),
        status: isWebHidSupported() ? 'idle' : 'unsupported',
      });
    },

    handleDisconnectEvent: (device) => {
      if (!activeDevice || device !== activeDevice) {
        return;
      }
      sessionToken += 1;
      void closeActiveDevice();
      set({ status: 'disconnected', probes: null, error: null });
    },

    handleConnectEvent: (device) => {
      if (!isAcceptedHidDevice(device)) {
        return;
      }
      if (activeDevice && activeDevice !== device) {
        return;
      }
      activeDevice = device;
      sessionToken += 1;
      set({
        device: readDeviceInfo(device),
        status: 'disconnected',
        probes: null,
        error: null,
      });
    },
  };
});

/** Listens for device plug and unplug events. Returns a detach function. */
export function attachHidListeners(): () => void {
  if (typeof navigator === 'undefined' || !navigator.hid) {
    return () => {};
  }
  const hid = navigator.hid;
  const onDisconnect = (event: HIDConnectionEvent) => {
    useConnectionStore.getState().handleDisconnectEvent(event.device);
  };
  const onConnect = (event: HIDConnectionEvent) => {
    useConnectionStore.getState().handleConnectEvent(event.device);
  };
  hid.addEventListener('disconnect', onDisconnect);
  hid.addEventListener('connect', onConnect);
  return () => {
    hid.removeEventListener('disconnect', onDisconnect);
    hid.removeEventListener('connect', onConnect);
  };
}
