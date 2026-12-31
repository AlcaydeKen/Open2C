import type { DriverDefinition } from './types';

export const UNIVERSAL_GAMEPAD_DRIVER_ID = 'universal-gamepad';

/**
 * Fallback driver for any Gamepad API controller, unknown HID controller, or device
 * with missing metadata. It maps standard gamepad inputs and never sends HID reports.
 */
export const universalGamepadDriver: DriverDefinition = {
  id: UNIVERSAL_GAMEPAD_DRIVER_ID,
  label: 'Universal Gamepad',
  fallback: true,
  match() {
    return true;
  },
  capabilities: {
    readVerified: false,
    writeVerified: false,
    readOnlyProbes: false,
    telemetry: false,
  },
};
