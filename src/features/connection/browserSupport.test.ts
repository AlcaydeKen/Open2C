import { describe, expect, it } from 'vitest';
import { detectBrowserSupport, type SupportEnvironment } from './browserSupport';

function environment(overrides: Partial<SupportEnvironment> = {}): SupportEnvironment {
  return {
    hasHid: true,
    hasGamepads: true,
    hasIndexedDb: true,
    isSecureContext: true,
    ...overrides,
  };
}

describe('detectBrowserSupport', () => {
  it('marks all checks as available in a supported browser', () => {
    const checks = detectBrowserSupport(environment());
    expect(checks.every((check) => check.ok)).toBe(true);
    expect(checks.map((check) => check.label)).toEqual([
      'WebHID',
      'Gamepad API',
      'IndexedDB',
      'Secure context',
    ]);
  });

  it('fails WebHID when HID is missing or the context is not secure', () => {
    for (const env of [environment({ hasHid: false }), environment({ isSecureContext: false })]) {
      const checks = detectBrowserSupport(env);
      expect(checks.find((check) => check.id === 'hid')?.ok).toBe(false);
    }
  });

  it('fails the Gamepad API check when getGamepads is missing', () => {
    const checks = detectBrowserSupport(environment({ hasGamepads: false }));
    expect(checks.find((check) => check.id === 'gamepad')?.ok).toBe(false);
  });
});
