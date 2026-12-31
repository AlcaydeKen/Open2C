import { isGenericGamepadHid, reportMapHasReportId, type DriverDefinition, type HidIdentity } from './types';

export const DUALSENSE_DRIVER_ID = 'sony-dualsense';
export const SONY_VENDOR_ID = 0x054c;
export const DUALSENSE_PRODUCT_ID = 0x0ce6;

export const DUALSENSE_INPUT_REPORT_ID = 0x01;
export const DUALSENSE_OUTPUT_REPORT_ID = 0x02;
export const DUALSENSE_FEATURE_REPORT_ID = 0x20;

function collectionsHaveReports(hid: HidIdentity): { input01: boolean; feature20: boolean } {
  let input01 = false;
  let feature20 = false;
  const visit = (collection: NonNullable<HidIdentity['collections']>[number]) => {
    if (!collection || typeof collection !== 'object') {
      return;
    }
    const anyCollection = collection as {
      inputReports?: readonly { reportId?: number }[];
      featureReports?: readonly { reportId?: number }[];
      children?: readonly unknown[];
    };
    if (anyCollection.inputReports?.some((report) => report.reportId === DUALSENSE_INPUT_REPORT_ID)) {
      input01 = true;
    }
    if (anyCollection.featureReports?.some((report) => report.reportId === DUALSENSE_FEATURE_REPORT_ID)) {
      feature20 = true;
    }
    for (const child of anyCollection.children ?? []) {
      visit(child as NonNullable<HidIdentity['collections']>[number]);
    }
  };
  for (const collection of hid.collections ?? []) {
    visit(collection);
  }
  return { input01, feature20 };
}

/** Telemetry needs the USB input report 0x01 and the firmware feature report 0x20. */
export function dualsenseTelemetrySupported(hid: HidIdentity | null | undefined): boolean {
  if (!hid) {
    return false;
  }
  if (
    reportMapHasReportId(hid.reportMap, DUALSENSE_INPUT_REPORT_ID) &&
    reportMapHasReportId(hid.reportMap, DUALSENSE_FEATURE_REPORT_ID)
  ) {
    return true;
  }
  const reports = collectionsHaveReports(hid);
  return reports.input01 && reports.feature20;
}

/**
 * Sony DualSense (USB `054c:0ce6`).
 * Read-only telemetry and volatile LED/rumble preview. No persistent config writes.
 * Bluetooth DualSense stays on the Gamepad API fallback.
 */
export const sonyDualSenseDriver: DriverDefinition = {
  id: DUALSENSE_DRIVER_ID,
  label: 'Sony DualSense',
  match({ hid }) {
    if (!hid) {
      return false;
    }
    if (hid.vendorId !== SONY_VENDOR_ID || hid.productId !== DUALSENSE_PRODUCT_ID) {
      return false;
    }
    return isGenericGamepadHid(hid);
  },
  capabilities: {
    readVerified: true,
    writeVerified: false,
    readOnlyProbes: false,
    telemetry: true,
  },
  capabilitiesFor({ hid }) {
    const telemetry = dualsenseTelemetrySupported(hid);
    return {
      readVerified: telemetry,
      writeVerified: false,
      readOnlyProbes: false,
      telemetry,
    };
  },
  telemetryReports: [
    'Input report 0x01 (64 bytes): battery, touchpad, hardware trigger status',
    'Feature report 0x20: firmware version (read-only)',
  ],
  previewOutputs: [
    'Output report 0x02: lightbar RGB, player LEDs, rumble, trigger effect preview (volatile)',
  ],
  writeReason: 'DualSense has no persistent config writes. Preview output is volatile and resets on stop.',
};
