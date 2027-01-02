import type { DeviceManifest } from '../../domain/manifests';
import { isUltimate2WriteVerified, ultimate2ConfigPage, U2_WIRELESS_PRODUCT_ID_6012 } from '../drivers/8bitdo-u2-wireless';
import { dualsenseTelemetrySupported } from '../drivers/sony-dualsense';
import type { DriverCapabilities, DriverDefinition } from '../drivers/types';
import { manifestMatchesBootloader, manifestMatchesHid } from './match';

/** Builds a pure DriverDefinition from a validated manifest. No React or DOM APIs. */
export function createDriverFromManifest(manifest: DeviceManifest): DriverDefinition {
  const isCustom = manifest.origin === 'custom';
  const baseCapabilities: DriverCapabilities = {
    readVerified: manifest.capabilities.readVerified,
    writeVerified: isCustom ? false : manifest.capabilities.writeVerified,
    readOnlyProbes: manifest.capabilities.readOnlyProbes,
    telemetry: manifest.capabilities.telemetry,
  };

  const driver: DriverDefinition = {
    id: manifest.id,
    label: manifest.name,
    fallback: manifest.match.fallback === true,
    match({ hid }) {
      return manifestMatchesHid(manifest, hid);
    },
    capabilities: baseCapabilities,
    writeReason: manifest.writeReason,
  };

  if (manifest.bootloader && !driver.capabilitiesFor) {
    driver.capabilitiesFor = ({ hid }) => {
      if (manifestMatchesBootloader(manifest, hid)) {
        return {
          readVerified: false,
          writeVerified: false,
          readOnlyProbes: false,
          telemetry: false,
          bootloaderMode: true,
        };
      }
      return baseCapabilities;
    };
  }

  if (manifest.id === 'sony-dualsense') {
    driver.capabilitiesFor = ({ hid }) => {
      const telemetry = dualsenseTelemetrySupported(hid);
      return {
        readVerified: telemetry,
        writeVerified: false,
        readOnlyProbes: false,
        telemetry,
      };
    };
  } else if (manifest.id === '8bitdo-u2-wireless') {
    driver.capabilitiesFor = ({ hid }) => {
      const configPage = ultimate2ConfigPage(hid);
      const readVerified = configPage !== null;
      const writeVerified = readVerified && !isCustom && isUltimate2WriteVerified();
      return {
        readVerified,
        writeVerified,
        readOnlyProbes: false,
        telemetry: readVerified,
      };
    };
    driver.inputHintFor = ({ hid }) => {
      if (hid?.productId === U2_WIRELESS_PRODUCT_ID_6012) {
        return 'No verified config channel on 2dc8:6012. Live input uses the Gamepad API.';
      }
      return undefined;
    };
  }

  if (manifest.display?.telemetry) {
    driver.telemetryReports = manifest.display.telemetry;
  }
  if (manifest.display?.preview) {
    driver.previewOutputs = manifest.display.preview;
  }
  if (manifest.display?.onboardWrites) {
    driver.onboardWrites = manifest.display.onboardWrites;
  }

  return driver;
}
