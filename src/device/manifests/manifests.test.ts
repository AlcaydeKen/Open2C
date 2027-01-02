import { describe, expect, it } from 'vitest';
import {
  DeviceManifestSchema,
  type DeviceManifest,
  type DeviceManifestProbe,
} from '../../domain/manifests';
import { detectControllerCapabilities, getRegisteredDrivers, getWebHidRequestFilters } from '../drivers/registry';
import type { HidIdentity } from '../drivers/types';
import { BUILTIN_MANIFESTS, isBuiltinManifestId } from './builtin';
import { createDriverFromManifest } from './driverFactory';
import { findManifestForHid, manifestChannelVerified, manifestMatchesHid } from './match';
import { buildManifestDraft, inspectHidDevice } from './inspect';
import { evaluateDeviceReadiness, overallReadiness } from './readiness';

const CUSTOM_MANIFEST: DeviceManifest = DeviceManifestSchema.parse({
  format: 'open2c-device-manifest',
  version: 1,
  id: 'custom-test-pad',
  name: 'Custom Test Pad',
  evidence: 'generated-draft',
  origin: 'custom',
  match: { vendorId: 0x1234, productIds: [0x5678], usagePages: [0x01] },
  capabilities: {
    readVerified: true,
    writeVerified: false,
    readOnlyProbes: true,
    telemetry: true,
  },
});

const FIXTURE_WRITABLE: DeviceManifest = DeviceManifestSchema.parse({
  format: 'open2c-device-manifest',
  version: 1,
  id: 'fixture-writable',
  name: 'Fixture Writable',
  evidence: 'hardware-verified',
  origin: 'builtin',
  match: { vendorId: 0xaaaa, productIds: [0xbbbb], usagePages: [0xff00] },
  capabilities: {
    readVerified: true,
    writeVerified: true,
    readOnlyProbes: false,
    telemetry: true,
  },
  onboard: {
    recordLength: 64,
    slotCount: 1,
    slots: [
      {
        nameOffset: 0,
        nameLength: 16,
        nameEncoding: 'utf16be',
        fields: [{ kind: 'byte', offset: 32, length: 1 }],
      },
    ],
  },
});

describe('built-in manifests', () => {
  it('ships the four v2.0.0 drivers in the documented order', () => {
    expect(BUILTIN_MANIFESTS.map((manifest) => manifest.id)).toEqual([
      '8bitdo-u2c',
      'sony-dualsense',
      '8bitdo-u2-wireless',
      'universal-gamepad',
    ]);
    expect(isBuiltinManifestId('8bitdo-u2c')).toBe(true);
    expect(isBuiltinManifestId('custom-test-pad')).toBe(false);
    for (const manifest of BUILTIN_MANIFESTS) {
      expect(manifest.origin).toBe('builtin');
    }
  });

  it('matches the Ultimate 2C only with its vendor usage page', () => {
    const u2c = BUILTIN_MANIFESTS.find((manifest) => manifest.id === '8bitdo-u2c')!;
    const withPage: HidIdentity = {
      vendorId: 0x2dc8,
      productId: 0x310a,
      collections: [{ usagePage: 0xff7a }],
    };
    expect(manifestMatchesHid(u2c, withPage)).toBe(true);
    expect(manifestChannelVerified(u2c, withPage)).toBe(true);
    expect(
      manifestMatchesHid(u2c, { ...withPage, collections: [{ usagePage: 0x01, usage: 0x05 }] }),
    ).toBe(false);
  });

  it('keeps WebHID picker filters and built-in detection unchanged', () => {
    expect(getWebHidRequestFilters()).toEqual([
      { vendorId: 0x2dc8, usagePage: 0xff7a },
      { vendorId: 0x2dc8, usagePage: 0xffa0 },
      { vendorId: 0x054c },
      { vendorId: 0x2dc8, productId: 0x3208, usagePage: 0x008c },
      { usagePage: 0x01, usage: 0x04 },
      { usagePage: 0x01, usage: 0x05 },
    ]);
    expect(detectControllerCapabilities({ hid: { vendorId: 0x2dc8, productId: 0x310a } })).toBeDefined();
  });
});

describe('custom manifest safety gates', () => {
  it('never classifies a custom manifest as Onboard Read/Write', () => {
    const driver = createDriverFromManifest(CUSTOM_MANIFEST);
    expect(driver.capabilities.writeVerified).toBe(false);
    const result = detectControllerCapabilities(
      { hid: { vendorId: 0x1234, productId: 0x5678, collections: [{ usagePage: 0x01 }] } },
      [driver],
    );
    expect(result.driverId).toBe('custom-test-pad');
    expect(result.tier).toBe('vendor-read-only');
    expect(result.onboardingReady).toBe(false);
  });

  it('matches custom devices and adds a picker filter without changing built-in filters', () => {
    const hid = { vendorId: 0x1234, productId: 0x5678, collections: [{ usagePage: 0x01 }] };
    expect(findManifestForHid([...BUILTIN_MANIFESTS, CUSTOM_MANIFEST], hid)?.id).toBe(
      'custom-test-pad',
    );
    const drivers = getRegisteredDrivers([CUSTOM_MANIFEST]);
    expect(drivers.map((driver) => driver.id)).toEqual([
      '8bitdo-u2c',
      'sony-dualsense',
      '8bitdo-u2-wireless',
      'custom-test-pad',
      'universal-gamepad',
    ]);
    const filters = getWebHidRequestFilters([CUSTOM_MANIFEST]);
    expect(filters.slice(0, 3)).toEqual([
      { vendorId: 0x2dc8, usagePage: 0xff7a },
      { vendorId: 0x2dc8, usagePage: 0xffa0 },
      { vendorId: 0x054c },
    ]);
    expect(filters).toContainEqual({ vendorId: 0x1234, usagePage: 0x01 });
  });

  it('ignores custom manifests that try to reuse a built-in id', () => {
    const fake = DeviceManifestSchema.parse({
      ...CUSTOM_MANIFEST,
      id: '8bitdo-u2c',
      match: { vendorId: 0x9999, productIds: [0x0001] },
    });
    const drivers = getRegisteredDrivers([fake]);
    expect(drivers.filter((driver) => driver.id === '8bitdo-u2c')).toHaveLength(1);
    expect(drivers.some((driver) => driver.id === '8bitdo-u2c' && driver.label === 'Custom Test Pad')).toBe(false);
  });

  it('blocks Channel Verified and Ready to Write for custom manifests', () => {
    const hid = { vendorId: 0x1234, productId: 0x5678, collections: [{ usagePage: 0x01 }] };
    expect(manifestChannelVerified(CUSTOM_MANIFEST, hid)).toBe(false);
    const steps = evaluateDeviceReadiness({
      matchedManifest: CUSTOM_MANIFEST,
      channelVerified: manifestChannelVerified(CUSTOM_MANIFEST, hid),
      backupDownloaded: true,
      backupReverified: true,
      backupMatchesBaseline: true,
      writeReady: true,
    });
    expect(steps.map((step) => step.id)).toEqual(['manifest', 'channel', 'backup', 'ready']);
    expect(steps.map((step) => step.label)).toEqual([
      'Manifest Matched',
      'Channel Verified',
      'Backup & SHA-256 Verified',
      'Ready to Write',
    ]);
    expect(steps[0]?.status).toBe('done');
    expect(steps[1]?.status).toBe('current');
    expect(steps[2]?.status).toBe('blocked');
    expect(steps[3]?.status).toBe('blocked');
    expect(steps[3]?.reason).toContain('Custom manifests stay at Ready to Write = false');
    expect(overallReadiness(steps)).toBe('blocked');
  });
});

describe('readiness pipeline', () => {
  it('marks all four steps done only when every gate passes', () => {
    const steps = evaluateDeviceReadiness({
      matchedManifest: FIXTURE_WRITABLE,
      channelVerified: true,
      backupDownloaded: true,
      backupReverified: true,
      backupMatchesBaseline: true,
      writeReady: true,
    });
    expect(steps.every((step) => step.status === 'done')).toBe(true);
    expect(overallReadiness(steps)).toBe('ready');
  });

  it('keeps Ready to Write current when G2 write verification is pending', () => {
    const hid = { vendorId: 0xaaaa, productId: 0xbbbb, collections: [{ usagePage: 0xff00 }] };
    expect(manifestChannelVerified(FIXTURE_WRITABLE, hid)).toBe(true);
    const steps = evaluateDeviceReadiness({
      matchedManifest: FIXTURE_WRITABLE,
      channelVerified: true,
      backupDownloaded: true,
      backupReverified: true,
      backupMatchesBaseline: true,
      writeReady: false,
    });
    expect(steps[3]?.status).toBe('current');
    expect(steps[3]?.reason).toContain('G1 and G2');
    expect(overallReadiness(steps)).toBe('blocked');
  });

  it('blocks the first step when only the fallback manifest matches', () => {
    const universal = BUILTIN_MANIFESTS.find((manifest) => manifest.id === 'universal-gamepad')!;
    const steps = evaluateDeviceReadiness({
      matchedManifest: universal,
      channelVerified: false,
      backupDownloaded: false,
      backupReverified: false,
      backupMatchesBaseline: false,
      writeReady: false,
    });
    expect(steps[0]?.status).toBe('current');
    expect(steps[1]?.status).toBe('blocked');
    expect(steps[2]?.status).toBe('blocked');
    expect(steps[3]?.status).toBe('blocked');
    expect(overallReadiness(steps)).toBe('blocked');
  });

  it('reports Backup & SHA-256 as current after a verified channel but before a backup', () => {
    const steps = evaluateDeviceReadiness({
      matchedManifest: FIXTURE_WRITABLE,
      channelVerified: true,
      backupDownloaded: false,
      backupReverified: false,
      backupMatchesBaseline: false,
      writeReady: false,
    });
    expect(steps.map((step) => step.status)).toEqual(['done', 'done', 'current', 'blocked']);
  });
});

describe('read-only descriptor inspection and draft export', () => {
  const identity: HidIdentity = {
    vendorId: 0x1234,
    productId: 0x5678,
    productName: 'Test Pad',
    collections: [
      {
        usagePage: 0x01,
        usage: 0x05,
        children: [],
        inputReports: [{ reportId: 0x01 }],
        outputReports: [{ reportId: 0x02 }],
        featureReports: [{ reportId: 0x03 }],
      },
    ] as unknown as HidIdentity['collections'],
    // Report ID 0x02, report size 8 bits, report count 4, input (main) -> 4 bytes.
    reportMap: Uint8Array.from([0x85, 0x02, 0x75, 0x08, 0x95, 0x04, 0x81, 0x02]),
  };

  it('inspects collections and report map bytes without touching the device', () => {
    const inspected = inspectHidDevice(identity);
    expect(inspected.usagePages).toEqual([0x01]);
    expect(inspected.reports).toContainEqual({ kind: 'input', reportId: 1, lengthBytes: null });
    expect(inspected.reports).toContainEqual({ kind: 'output', reportId: 2, lengthBytes: null });
    expect(inspected.reports).toContainEqual({ kind: 'feature', reportId: 3, lengthBytes: null });
    expect(inspected.reports).toContainEqual({ kind: 'input', reportId: 2, lengthBytes: 4 });
  });

  it('builds a valid custom draft that never enables writes or invents onboard offsets', () => {
    const inspected = inspectHidDevice(identity);
    const draft = buildManifestDraft({ inspected, matchedManifest: null });
    expect(draft.origin).toBe('custom');
    expect(draft.evidence).toBe('generated-draft');
    expect(draft.capabilities.writeVerified).toBe(false);
    expect(draft.onboard).toBeUndefined();
    expect(draft.probes).toBeUndefined();
    expect(DeviceManifestSchema.safeParse(draft).success).toBe(true);
  });

  it('copies known read-only probes and onboard schema only from a matched manifest', () => {
    const u2c = BUILTIN_MANIFESTS.find((manifest) => manifest.id === '8bitdo-u2c')!;
    const inspected = inspectHidDevice(identity);
    const draft = buildManifestDraft({ inspected, matchedManifest: u2c });
    expect(draft.probes?.map((probe: DeviceManifestProbe) => probe.id)).toEqual([
      'identify',
      'c1',
    ]);
    expect(draft.probes?.every((probe: DeviceManifestProbe) => probe.readOnly)).toBe(true);

    const ultimate = BUILTIN_MANIFESTS.find((manifest) => manifest.id === '8bitdo-u2-wireless')!;
    const withOnboard = buildManifestDraft({ inspected, matchedManifest: ultimate });
    expect(withOnboard.onboard?.recordLength).toBe(1592);
    expect(withOnboard.capabilities.writeVerified).toBe(false);
  });
});
