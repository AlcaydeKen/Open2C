import { isGamepadApiSupported } from '../../device/gamepad/poller';
import { isWebHidSupported } from '../../device/hid/permissions';
import { isIndexedDbAvailable } from '../../lib/storage';

export interface SupportCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface SupportEnvironment {
  hasHid: boolean;
  hasGamepads: boolean;
  hasIndexedDb: boolean;
  isSecureContext: boolean;
}

export function readEnvironment(): SupportEnvironment {
  return {
    hasHid: isWebHidSupported(),
    hasGamepads: isGamepadApiSupported(),
    hasIndexedDb: isIndexedDbAvailable(),
    isSecureContext: typeof window !== 'undefined' && window.isSecureContext,
  };
}

export function detectBrowserSupport(environment: SupportEnvironment): SupportCheck[] {
  return [
    {
      id: 'hid',
      label: 'WebHID',
      ok: environment.hasHid && environment.isSecureContext,
      detail: 'Needed for device inspection. Use desktop Chrome or Edge on HTTPS or localhost.',
    },
    {
      id: 'gamepad',
      label: 'Gamepad API',
      ok: environment.hasGamepads,
      detail: 'Needed for the live input tester, circularity, polling rate, and trigger curves.',
    },
    {
      id: 'storage',
      label: 'IndexedDB',
      ok: environment.hasIndexedDb,
      detail: 'Stores local profiles in this browser. No data leaves your device.',
    },
    {
      id: 'secure',
      label: 'Secure context',
      ok: environment.isSecureContext,
      detail: 'WebHID only works on HTTPS or localhost.',
    },
  ];
}
