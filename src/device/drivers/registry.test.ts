import { describe, expect, it } from 'vitest';
import {
  detectControllerCapabilities,
  DRIVER_REGISTRY,
  getDriverById,
  getWebHidRequestFilters,
  isKnownOrGenericHidDevice,
  readGamepadIdentity,
} from './registry';
import {
  collectHidUsagePages,
  hasHidUsagePage,
  reportMapHasUsagePage,
  tierForCapabilities,
  type DriverDefinition,
  type HidIdentity,
} from './types';

const U2C_HID: HidIdentity = {
  vendorId: 0x2dc8,
  productId: 0x310a,
  productName: '8BitDo Ultimate 2C',
  collections: [{ usagePage: 0xff7a, usage: 0x01 }],
};

const GENERIC_HID: HidIdentity = {
  vendorId: 0x1234,
  productId: 0x5678,
  productName: 'Generic USB Gamepad',
  collections: [{ usagePage: 0x01, usage: 0x05 }],
};

describe('driver registry detection', () => {
  it('classifies the wired 8BitDo Ultimate 2C as vendor read-only telemetry', () => {
    const result = detectControllerCapabilities({ hid: U2C_HID });

    expect(result).toEqual({
      driverId: '8bitdo-u2c',
      label: '8BitDo Ultimate 2C',
      tier: 'vendor-read-only',
      tierLabel: 'Vendor Read-Only Telemetry',
      readOnlyProbes: true,
      onboardingReady: false,
    });
  });

  it('resolves the 2DC8:3208 bootloader device to 8bitdo-u2c in locked Bootloader Mode', () => {
    const result = detectControllerCapabilities({
      hid: {
        vendorId: 0x2dc8,
        productId: 0x3208,
        productName: '8BitDo Ultimate 2C',
        collections: [{ usagePage: 0x008c, usage: 0x01 }],
      },
    });

    expect(result.driverId).toBe('8bitdo-u2c');
    expect(result.label).toBe('8BitDo Ultimate 2C');
    expect(result.tier).toBe('bootloader');
    expect(result.tierLabel).toBe('Bootloader Mode');
    expect(result.readOnlyProbes).toBe(false);
    expect(result.onboardingReady).toBe(false);
    expect(result.writeReason).toContain('Bootloader Mode');
    expect(tierForCapabilities({ ...getDriverById('8bitdo-u2c')!.capabilities, bootloaderMode: true })).toBe(
      'bootloader',
    );
  });

  it('does not resolve the bootloader PID without the declared bootloader usage page', () => {
    const result = detectControllerCapabilities({
      hid: {
        vendorId: 0x2dc8,
        productId: 0x3208,
        collections: [{ usagePage: 0xff7a, usage: 0x01 }],
      },
    });

    expect(result.driverId).toBe('universal-gamepad');
  });

  it('does not match the Ultimate 2C without the vendor usage page', () => {
    const result = detectControllerCapabilities({
      hid: { ...U2C_HID, collections: [{ usagePage: 0x01, usage: 0x05 }] },
    });

    expect(result.driverId).toBe('universal-gamepad');
    expect(result.tier).toBe('universal-gamepad');
    expect(result.readOnlyProbes).toBe(false);
  });

  it('uses report map bytes when collections are missing', () => {
    const result = detectControllerCapabilities({
      hid: {
        vendorId: 0x2dc8,
        productId: 0x310a,
        collections: [],
        reportMap: Uint8Array.from([0x05, 0x01, 0x06, 0x7a, 0xff, 0x09]),
      },
    });

    expect(result.driverId).toBe('8bitdo-u2c');
    expect(result.tier).toBe('vendor-read-only');
  });

  it('falls back for a standard-mapping gamepad', () => {
    const result = detectControllerCapabilities({
      gamepad: {
        id: 'Generic USB Gamepad (STANDARD GAMEPAD)',
        mapping: 'standard',
        buttonsLength: 17,
        axesLength: 4,
        connected: true,
      },
    });

    expect(result.driverId).toBe('universal-gamepad');
    expect(result.label).toBe('Universal Gamepad');
    expect(result.tier).toBe('universal-gamepad');
    expect(result.tierLabel).toBe('Universal Gamepad Fallback');
    expect(result.readOnlyProbes).toBe(false);
    expect(result.onboardingReady).toBe(false);
    expect(result.inputHint).toBeUndefined();
  });

  it('marks a non-standard gamepad with a generic mapping note', () => {
    const result = detectControllerCapabilities({
      gamepad: { id: 'Odd pad', mapping: '', buttonsLength: 12, axesLength: 4, connected: true },
    });

    expect(result.driverId).toBe('universal-gamepad');
    expect(result.inputHint).toBe('generic mapping');
  });

  it('falls back for unknown HID and missing metadata without throwing', () => {
    const unknown = detectControllerCapabilities({ hid: GENERIC_HID });
    expect(unknown.driverId).toBe('universal-gamepad');
    expect(unknown.tierLabel).toBe('Universal Gamepad Fallback');

    expect(detectControllerCapabilities({}).driverId).toBe('universal-gamepad');
    expect(detectControllerCapabilities({ hid: null, gamepad: null }).driverId).toBe(
      'universal-gamepad',
    );
    expect(
      detectControllerCapabilities({
        hid: { vendorId: Number.NaN, productId: undefined, collections: null },
      }).driverId,
    ).toBe('universal-gamepad');
  });

  it('ignores a broken driver matcher and still resolves the fallback', () => {
    const broken: DriverDefinition = {
      id: 'broken',
      label: 'Broken',
      match() {
        throw new Error('boom');
      },
      capabilities: {
        readVerified: false,
        writeVerified: false,
        readOnlyProbes: false,
        telemetry: false,
      },
    };

    expect(detectControllerCapabilities({ hid: U2C_HID }, [broken]).driverId).toBe(
      'universal-gamepad',
    );
  });

  it('reserves the Onboard Read/Write tier for a fixture driver with verified read and write', () => {
    const fixture: DriverDefinition = {
      id: 'fixture-onboard',
      label: 'Fixture Onboard Controller',
      match: ({ hid }) => hid?.vendorId === 0xaaaa && hid.productId === 0xbbbb,
      capabilities: {
        readVerified: true,
        writeVerified: true,
        readOnlyProbes: false,
        telemetry: true,
      },
    };

    const result = detectControllerCapabilities(
      { hid: { vendorId: 0xaaaa, productId: 0xbbbb } },
      [fixture, ...DRIVER_REGISTRY],
    );

    expect(result).toMatchObject({
      driverId: 'fixture-onboard',
      tier: 'onboard-read-write',
      tierLabel: 'Onboard Read/Write',
      readOnlyProbes: false,
      onboardingReady: true,
    });
    expect(tierForCapabilities(fixture.capabilities)).toBe('onboard-read-write');
    expect(tierForCapabilities({ readVerified: true, writeVerified: false, readOnlyProbes: false, telemetry: false })).toBe(
      'vendor-read-only',
    );
    expect(tierForCapabilities({ readVerified: false, writeVerified: false, readOnlyProbes: false, telemetry: false })).toBe(
      'universal-gamepad',
    );
  });

  it('ships the four registered drivers in the documented order', () => {
    expect(DRIVER_REGISTRY.map((driver) => driver.id)).toEqual([
      '8bitdo-u2c',
      'sony-dualsense',
      '8bitdo-u2-wireless',
      'universal-gamepad',
    ]);
    expect(getDriverById('8bitdo-u2c')?.capabilities.readOnlyProbes).toBe(true);
    expect(getDriverById('universal-gamepad')?.capabilities.readOnlyProbes).toBe(false);
    expect(getDriverById('missing')).toBeNull();
  });

  it('detects USB Sony DualSense and turns telemetry on only with reports 0x01 and 0x20', () => {
    const base = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      productName: 'Sony DualSense',
      collections: [{ usagePage: 0x01, usage: 0x05 }],
    };
    const withReports = detectControllerCapabilities({
      hid: {
        ...base,
        collections: [
          {
            usagePage: 0x01,
            usage: 0x05,
            inputReports: [{ reportId: 0x01 }],
            featureReports: [{ reportId: 0x20 }],
          },
        ] as unknown as HidIdentity['collections'],
      },
    });
    expect(withReports.driverId).toBe('sony-dualsense');
    expect(withReports.tier).toBe('vendor-read-only');
    expect(withReports.writeReason).toContain('volatile');

    const withoutReports = detectControllerCapabilities({ hid: base });
    expect(withoutReports.driverId).toBe('sony-dualsense');
    expect(withoutReports.tier).toBe('universal-gamepad');

    const reportMapDetected = detectControllerCapabilities({
      hid: {
        ...base,
        reportMap: Uint8Array.from([0x85, 0x01, 0x85, 0x20]),
      },
    });
    expect(reportMapDetected.tier).toBe('vendor-read-only');
  });

  it('matches Ultimate 2 Wireless identities and keeps writes gated by evidence', () => {
    const wired = detectControllerCapabilities({
      hid: {
        vendorId: 0x2dc8,
        productId: 0x310b,
        collections: [{ usagePage: 0xff7a, usage: 0x01 }],
      },
    });
    expect(wired.driverId).toBe('8bitdo-u2-wireless');
    expect(wired.tier).toBe('vendor-read-only');
    expect(wired.onboardingReady).toBe(false);
    expect(wired.writeReason).toContain('G1 and G2');

    const dongle = detectControllerCapabilities({
      hid: {
        vendorId: 0x2dc8,
        productId: 0x6013,
        collections: [{ usagePage: 0xffa0, usage: 0x01 }],
      },
    });
    expect(dongle.driverId).toBe('8bitdo-u2-wireless');
    expect(dongle.tier).toBe('vendor-read-only');

    const bare6012 = detectControllerCapabilities({
      hid: { vendorId: 0x2dc8, productId: 0x6012, collections: [] },
    });
    expect(bare6012.driverId).toBe('8bitdo-u2-wireless');
    expect(bare6012.tier).toBe('universal-gamepad');
    expect(bare6012.inputHint).toContain('2dc8:6012');
  });
});

describe('WebHID filters and evidence helpers', () => {
  it('returns registered driver filters followed by generic gamepad filters', () => {
    expect(getWebHidRequestFilters()).toEqual([
      { vendorId: 0x2dc8, usagePage: 0xff7a },
      { vendorId: 0x2dc8, usagePage: 0xffa0 },
      { vendorId: 0x054c },
      { vendorId: 0x2dc8, productId: 0x3208, usagePage: 0x008c },
      { usagePage: 0x01, usage: 0x04 },
      { usagePage: 0x01, usage: 0x05 },
    ]);
  });

  it('collects nested usage pages and scans report maps', () => {
    expect(
      collectHidUsagePages({
        usagePages: [0xff7a],
        collections: [{ usagePage: 0x01, children: [{ usagePage: 0x09 }] }],
      }),
    ).toEqual([0x01, 0x09, 0xff7a]);
    expect(
      hasHidUsagePage({ collections: [{ usagePage: 0x01, children: [{ usagePage: 0xff7a }] }] }, 0xff7a),
    ).toBe(true);
    expect(reportMapHasUsagePage(Uint8Array.from([0x06, 0x7a, 0xff]), 0xff7a)).toBe(true);
    expect(reportMapHasUsagePage(Uint8Array.from([0x06, 0x01, 0x00]), 0xff7a)).toBe(false);
    expect(reportMapHasUsagePage(null, 0xff7a)).toBe(false);
  });

  it('accepts registered devices and generic gamepad HID, and rejects unknown vendor HID', () => {
    expect(isKnownOrGenericHidDevice({ hid: U2C_HID })).toBe(true);
    expect(isKnownOrGenericHidDevice({ hid: GENERIC_HID })).toBe(true);
    expect(
      isKnownOrGenericHidDevice({
        hid: {
          vendorId: 0x9999,
          productId: 0x0001,
          collections: [{ usagePage: 0xff00, usage: 0x01 }],
        },
      }),
    ).toBe(false);
    expect(isKnownOrGenericHidDevice({})).toBe(false);
  });

  it('reads gamepad metadata safely', () => {
    const pad = {
      id: 'Pad',
      mapping: 'standard',
      buttons: new Array(17).fill({}),
      axes: [0, 0, 0, 0],
      connected: true,
      timestamp: 12.5,
    } as unknown as Gamepad;
    expect(readGamepadIdentity(pad)).toEqual({
      id: 'Pad',
      mapping: 'standard',
      buttonsLength: 17,
      axesLength: 4,
      connected: true,
      timestamp: 12.5,
    });
    expect(readGamepadIdentity(null)).toBeNull();
    const bad = {
      get id(): string {
        throw new Error('bad');
      },
    } as unknown as Gamepad;
    expect(readGamepadIdentity(bad)).toBeNull();
  });
});
