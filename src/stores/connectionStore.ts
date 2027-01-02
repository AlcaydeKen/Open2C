import { create } from 'zustand';
import {
  detectControllerCapabilities,
  getDriverById,
  getRegisteredDrivers,
  getWebHidRequestFilters,
  isKnownOrGenericHidDevice,
} from '../device/drivers/registry';
import type { CapabilityTier, HidIdentity } from '../device/drivers/types';
import { useManifestsStore } from './manifestsStore';
import { dualsenseTelemetrySupported } from '../device/drivers/sony-dualsense';
import { startDualSenseSession, type DualSenseSession } from '../device/hid/dualsense';
import type { DualSenseInputTelemetry, DualSensePreview } from '../device/protocol/dualsense';
import { isBootloaderHid } from '../device/manifests/bootloader';
import {
  classifyHidError,
  getKnownDevices,
  isWebHidSupported,
  readUsagePages,
  requestBootloaderDevices,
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
  writeReason?: string;
}

export interface ConnectedDeviceSummary extends DeviceInfo {
  key: string;
}

export interface ConnectionState {
  status: ConnectionStatus;
  device: DeviceInfo | null;
  connectedDevices: ConnectedDeviceSummary[];
  activeDeviceKey: string | null;
  probes: DeviceProbeResults | null;
  error: string | null;
  dualsenseTelemetry: DualSenseInputTelemetry | null;
  dualsenseFirmware: string | null;
  dualsensePreviewActive: boolean;
  init: () => Promise<void>;
  requestAndConnect: () => Promise<void>;
  connectBootloader: () => Promise<void>;
  connectKnown: () => Promise<void>;
  selectDevice: (key: string) => Promise<void>;
  disconnect: () => Promise<void>;
  release: () => void;
  handleDisconnectEvent: (device: HIDDevice) => void;
  handleConnectEvent: (device: HIDDevice) => void;
  sendDualSensePreview: (preview: DualSensePreview) => Promise<void>;
  resetDualSensePreview: () => Promise<void>;
}

/** The device we have permission for and can reconnect to. Kept out of React state. */
let activeDevice: HIDDevice | null = null;
/** All tracked WebHID devices for the session, keyed by a stable per-session key. */
const trackedDevices = new Map<string, HIDDevice>();
const deviceKeyCache = new WeakMap<HIDDevice, string>();
let deviceKeyCounter = 0;
/** Active DualSense telemetry/preview session. Kept out of React state. */
let dualsenseSession: DualSenseSession | null = null;

function deviceKeyFor(device: HIDDevice): string {
  const cached = deviceKeyCache.get(device);
  if (cached) {
    return cached;
  }
  deviceKeyCounter += 1;
  const key = `${(device.vendorId ?? 0).toString(16)}:${(device.productId ?? 0).toString(16)}:${deviceKeyCounter}`;
  deviceKeyCache.set(device, key);
  return key;
}

function trackDevice(device: HIDDevice): string {
  const key = deviceKeyFor(device);
  trackedDevices.set(key, device);
  return key;
}

function summarizeTrackedDevices(): ConnectedDeviceSummary[] {
  return [...trackedDevices.entries()].map(([key, device]) => ({
    key,
    ...readDeviceInfo(device),
  }));
}

/** Returns the active HID device for transports that are gated by the write engine. */
export function getActiveHidDevice(): HIDDevice | null {
  return activeDevice;
}

/** Returns all HID devices tracked in this session. */
export function getConnectedHidDevices(): HIDDevice[] {
  return [...trackedDevices.values()];
}

async function stopDualSenseSession(): Promise<void> {
  const session = dualsenseSession;
  dualsenseSession = null;
  if (session) {
    try {
      await session.close();
    } catch {
      // The device may already be gone.
    }
  }
}

function hasDualSenseTelemetry(device: HIDDevice): boolean {
  return dualsenseTelemetrySupported(
    hidIdentityFromDevice(
      device as HIDDevice & { reportMap?: ArrayBuffer | ArrayBufferView | null },
    ),
  );
}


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
  const customManifests = useManifestsStore.getState().custom;
  const capabilities = detectControllerCapabilities(
    { hid: identity },
    getRegisteredDrivers(customManifests),
  );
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
    ...(capabilities.writeReason ? { writeReason: capabilities.writeReason } : {}),
  };
}

export function createInitialConnectionState(): Pick<
  ConnectionState,
  | 'status'
  | 'device'
  | 'connectedDevices'
  | 'activeDeviceKey'
  | 'probes'
  | 'error'
  | 'dualsenseTelemetry'
  | 'dualsenseFirmware'
  | 'dualsensePreviewActive'
> {
  return {
    status: 'idle',
    device: null,
    connectedDevices: [],
    activeDeviceKey: null,
    probes: null,
    error: null,
    dualsenseTelemetry: null,
    dualsenseFirmware: null,
    dualsensePreviewActive: false,
  };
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
  const identity = hidIdentityFromDevice(
    device as HIDDevice & { reportMap?: ArrayBuffer | ArrayBufferView | null },
  );
  if (isBootloaderHid(identity)) {
    return true;
  }
  return isKnownOrGenericHidDevice(
    { hid: identity },
    useManifestsStore.getState().custom,
  );
}

export const useConnectionStore = create<ConnectionState>((set, get) => {
  const connectTo = async (device: HIDDevice): Promise<void> => {
    await stopDualSenseSession();
    activeDevice = device;
    const activeKey = trackDevice(device);
    const token = ++sessionToken;
    const info = readDeviceInfo(device);
    set({
      device: info,
      activeDeviceKey: activeKey,
      connectedDevices: summarizeTrackedDevices(),
      status: 'connecting',
      probes: null,
      error: null,
      dualsenseTelemetry: null,
      dualsenseFirmware: null,
      dualsensePreviewActive: false,
    });

    // Only drivers that declare approved read-only probes open the device.
    const driver = info.driverId ? getDriverById(info.driverId) : null;
    const normalProbesAllowed =
      Boolean(driver?.capabilities.readOnlyProbes) && info.capabilityTier !== 'bootloader';
    if (!normalProbesAllowed) {
      if (info.driverId === 'sony-dualsense' && hasDualSenseTelemetry(device)) {
        try {
          await stopDualSenseSession();
          const session = await startDualSenseSession(
            device as unknown as Parameters<typeof startDualSenseSession>[0],
            {
              onTelemetry: (telemetry) => {
                if (token === sessionToken) {
                  set({ dualsenseTelemetry: telemetry });
                }
              },
              onFirmware: (firmware) => {
                if (token === sessionToken) {
                  set({ dualsenseFirmware: firmware });
                }
              },
            },
          );
          if (token !== sessionToken) {
            await session.close();
            return;
          }
          dualsenseSession = session;
          set({ status: 'connected', probes: null });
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
        return;
      }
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
      for (const device of devices) {
        if (isAcceptedHidDevice(device)) {
          trackDevice(device);
        }
      }
      const known = devices.find(isAcceptedHidDevice);
      if (known) {
        activeDevice = known;
        const key = trackDevice(known);
        set({
          device: readDeviceInfo(known),
          activeDeviceKey: key,
          connectedDevices: summarizeTrackedDevices(),
          status: 'disconnected',
          error: null,
        });
      } else {
        set({ status: 'idle' });
      }
    },

    requestAndConnect: async () => {
      set({ status: 'requesting', error: null });
      try {
        const devices = await requestSupportedDevices(
          getWebHidRequestFilters(useManifestsStore.getState().custom),
        );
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

    connectBootloader: async () => {
      set({ status: 'requesting', error: null });
      try {
        const devices = await requestBootloaderDevices();
        if (devices.length === 0) {
          set({
            status: activeDevice ? 'disconnected' : 'idle',
            error: 'No bootloader device was selected.',
          });
          return;
        }
        await connectTo(devices[0]);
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

    selectDevice: async (key) => {
      const device = trackedDevices.get(key);
      if (!device) {
        return;
      }
      if (activeDevice === device && get().status === 'connected') {
        return;
      }
      await connectTo(device);
    },

    disconnect: async () => {
      sessionToken += 1;
      await stopDualSenseSession();
      await closeActiveDevice();
      set({
        status: activeDevice ? 'disconnected' : 'idle',
        probes: null,
        error: null,
        dualsenseTelemetry: null,
        dualsenseFirmware: null,
        dualsensePreviewActive: false,
      });
    },

    release: () => {
      sessionToken += 1;
      void stopDualSenseSession();
      void closeActiveDevice();
      activeDevice = null;
      trackedDevices.clear();
      set({
        ...createInitialConnectionState(),
        status: isWebHidSupported() ? 'idle' : 'unsupported',
      });
    },

    handleDisconnectEvent: (device) => {
      const key = deviceKeyCache.get(device);
      if (!key) {
        return;
      }
      trackedDevices.delete(key);
      if (!activeDevice || device !== activeDevice) {
        set({ connectedDevices: summarizeTrackedDevices() });
        return;
      }
      sessionToken += 1;
      void stopDualSenseSession();
      void closeActiveDevice();
      const remaining = [...trackedDevices.entries()];
      if (remaining.length > 0) {
        const [nextKey, nextDevice] = remaining[0]!;
        activeDevice = nextDevice;
        const token = ++sessionToken;
        void (async () => {
          if (token === sessionToken) {
            await connectTo(nextDevice);
          }
        })();
        set({ activeDeviceKey: nextKey });
        return;
      }
      set({
        status: 'disconnected',
        activeDeviceKey: null,
        connectedDevices: summarizeTrackedDevices(),
        probes: null,
        error: null,
        dualsenseTelemetry: null,
        dualsenseFirmware: null,
        dualsensePreviewActive: false,
      });
    },

    sendDualSensePreview: async (preview) => {
      if (!dualsenseSession) {
        set({ error: 'Connect a DualSense over USB to send a preview.' });
        return;
      }
      try {
        await dualsenseSession.sendPreview(preview);
        set({ dualsensePreviewActive: true });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : 'DualSense preview failed.' });
      }
    },

    resetDualSensePreview: async () => {
      if (!dualsenseSession) {
        set({ dualsensePreviewActive: false });
        return;
      }
      await dualsenseSession.resetPreview();
      set({ dualsensePreviewActive: false });
    },

    handleConnectEvent: (device) => {
      if (!isAcceptedHidDevice(device)) {
        return;
      }
      const key = trackDevice(device);
      const list = summarizeTrackedDevices();
      if (activeDevice && activeDevice !== device) {
        set({ connectedDevices: list });
        return;
      }
      if (activeDevice === device) {
        set({ connectedDevices: list });
        return;
      }
      activeDevice = device;
      sessionToken += 1;
      set({
        device: readDeviceInfo(device),
        activeDeviceKey: key,
        connectedDevices: list,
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
