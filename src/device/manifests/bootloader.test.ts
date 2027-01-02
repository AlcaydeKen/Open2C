import { describe, expect, it } from 'vitest';
import { DeviceManifestSchema, type DeviceManifest } from '../../domain/manifests';
import { getBootloaderRequestFilters, getWebHidRequestFilters } from '../drivers/registry';
import { BUILTIN_MANIFESTS } from './builtin';
import {
  bootloaderIdentityFromHid,
  buildBootloaderEntryGuide,
  defaultBootloaderManifest,
  evaluateBootloaderDetection,
  isBootloaderHid,
  matchBootloaderManifest,
} from './bootloader';

const CUSTOM_WITH_BOOTLOADER = DeviceManifestSchema.parse({
  format: 'open2c-device-manifest',
  version: 1,
  id: 'custom-boot-pad',
  name: 'Custom Boot Pad',
  evidence: 'generated-draft',
  origin: 'custom',
  match: { vendorId: 0x1234, productIds: [0x5678] },
  capabilities: {
    readVerified: true,
    writeVerified: false,
    readOnlyProbes: true,
    telemetry: false,
  },
  bootloader: {
    bootloaderPid: 0x9999,
    usagePage: 0x008c,
    entryComboSteps: [{ label: 'Hold buttons', detail: 'Connect wired USB.' }],
    restoreProtocolVerified: false,
  },
});

function u2cManifest(): DeviceManifest {
  return BUILTIN_MANIFESTS.find((manifest) => manifest.id === '8bitdo-u2c')!;
}

describe('bootloader manifest schema', () => {
  it('declares the verified 8BitDo Ultimate 2C bootloader block only', () => {
    const u2c = u2cManifest();
    expect(u2c.bootloader?.bootloaderPid).toBe(0x3208);
    expect(u2c.bootloader?.usagePage).toBe(0x008c);
    expect(u2c.bootloader?.restoreProtocolVerified).toBe(false);
    expect(u2c.bootloader?.entryComboSteps.map((step) => step.label)).toEqual([
      'Unplug USB',
      'Hold L1 + R1 while connecting wired USB',
      'Check for bootloader 2DC8:3208',
    ]);
    for (const id of ['8bitdo-u2-wireless', 'sony-dualsense', 'universal-gamepad']) {
      expect(BUILTIN_MANIFESTS.find((manifest) => manifest.id === id)?.bootloader).toBeUndefined();
    }
  });

  it('rejects restoreProtocolVerified on custom manifests and unverified built-ins', () => {
    const baseBootloader = {
      bootloaderPid: 0x3208,
      usagePage: 0x008c,
      entryComboSteps: [{ label: 'Hold', detail: 'Connect wired USB.' }],
      restoreProtocolVerified: true,
    };
    expect(
      DeviceManifestSchema.safeParse({
        format: 'open2c-device-manifest',
        version: 1,
        id: 'custom-boot-pad',
        name: 'Custom Boot Pad',
        evidence: 'hardware-verified',
        origin: 'custom',
        match: { vendorId: 0x1234, productIds: [0x5678] },
        capabilities: { readVerified: true, writeVerified: false, readOnlyProbes: true, telemetry: false },
        bootloader: baseBootloader,
      }).success,
    ).toBe(false);
    expect(
      DeviceManifestSchema.safeParse({
        format: 'open2c-device-manifest',
        version: 1,
        id: 'ref-boot-pad',
        name: 'Ref Boot Pad',
        evidence: 'protocol-reference',
        origin: 'builtin',
        match: { vendorId: 0x1234, productIds: [0x5678] },
        capabilities: { readVerified: true, writeVerified: false, readOnlyProbes: true, telemetry: false },
        bootloader: baseBootloader,
      }).success,
    ).toBe(false);
  });

  it('rejects erase, program, and flash command ids in bootloader probes', () => {
    const withProbe = (commandHex: string) => ({
      ...CUSTOM_WITH_BOOTLOADER,
      bootloader: {
        ...CUSTOM_WITH_BOOTLOADER.bootloader,
        probes: [
          {
            id: 'bootloader-identify',
            outputReportId: 0x81,
            commandHex,
            inputReportId: 0x02,
            parser: 'hex-reply',
            readOnly: true,
          },
        ],
      },
    });
    for (const forbidden of ['02 00', '03 10 00', '05 ff', 'A1 00', 'A2 00', 'A3 00']) {
      expect(DeviceManifestSchema.safeParse(withProbe(forbidden)).success).toBe(false);
    }
    expect(DeviceManifestSchema.safeParse(withProbe('01 00')).success).toBe(true);
  });
});

describe('bootloader detection', () => {
  it('matches 2DC8:3208 on usage page 0x008C and rejects normal mode devices', () => {
    const bootloaderHid = {
      vendorId: 0x2dc8,
      productId: 0x3208,
      collections: [{ usagePage: 0x008c }],
    };
    expect(matchBootloaderManifest(bootloaderIdentityFromHid(bootloaderHid))?.id).toBe('8bitdo-u2c');
    expect(isBootloaderHid(bootloaderHid)).toBe(true);
    expect(
      isBootloaderHid({ vendorId: 0x2dc8, productId: 0x310a, collections: [{ usagePage: 0xff7a }] }),
    ).toBe(false);
    expect(
      matchBootloaderManifest({ vendorId: 0x2dc8, productId: 0x3208, usagePages: [0x0001] }),
    ).toBeNull();
  });

  it('reports live status for none, bootloader, normal u2c, and unverified models', () => {
    expect(evaluateBootloaderDetection([]).status).toBe('none');
    const bootloader = evaluateBootloaderDetection(
      [{ vendorId: 0x2dc8, productId: 0x3208, usagePages: [0x008c] }],
      BUILTIN_MANIFESTS,
    );
    expect(bootloader.status).toBe('bootloader');
    expect(bootloader.message).toContain('Bootloader detected: 2DC8:3208 (0x008C)');
    expect(bootloader.message).toContain('Normal writes are blocked');

    const normalU2c = evaluateBootloaderDetection(
      [{ vendorId: 0x2dc8, productId: 0x310a, usagePages: [0xff7a] }],
      BUILTIN_MANIFESTS,
    );
    expect(normalU2c.status).toBe('normal');
    expect(normalU2c.entryVerified).toBe(true);
    expect(normalU2c.message).toContain('Normal mode device connected: 2DC8:310A');

    const dualsense = evaluateBootloaderDetection(
      [{ vendorId: 0x054c, productId: 0x0ce6, usagePages: [0x0001] }],
      BUILTIN_MANIFESTS,
    );
    expect(dualsense.status).toBe('normal');
    expect(dualsense.entryVerified).toBe(false);
    expect(dualsense.message).toContain('unverified');
  });

  it('builds the entry guide from the manifest and marks steps done when detected', () => {
    const u2c = u2cManifest();
    const guide = buildBootloaderEntryGuide(u2c, 1, false);
    expect(guide.map((step) => step.status)).toEqual(['done', 'current', 'pending']);
    expect(guide[1]?.label).toBe('Hold L1 + R1 while connecting wired USB');
    expect(guide[1]?.holdMs).toBe(3000);
    const detected = buildBootloaderEntryGuide(u2c, 1, true);
    expect(detected.every((step) => step.status === 'done')).toBe(true);
    expect(buildBootloaderEntryGuide(CUSTOM_WITH_BOOTLOADER, 0, false).length).toBeGreaterThan(0);
    expect(
      buildBootloaderEntryGuide(
        BUILTIN_MANIFESTS.find((manifest) => manifest.id === 'sony-dualsense')!,
        0,
        false,
      ),
    ).toEqual([]);
    expect(defaultBootloaderManifest(BUILTIN_MANIFESTS)?.id).toBe('8bitdo-u2c');
  });

  it('adds bootloader request filters from built-in manifests only', () => {
    const bootloaderFilter = { vendorId: 0x2dc8, productId: 0x3208, usagePage: 0x008c };
    expect(getBootloaderRequestFilters()).toEqual([bootloaderFilter]);
    expect(getBootloaderRequestFilters([...BUILTIN_MANIFESTS, CUSTOM_WITH_BOOTLOADER])).toEqual([
      bootloaderFilter,
    ]);
    expect(getWebHidRequestFilters()).toContainEqual(bootloaderFilter);
    expect(getWebHidRequestFilters([CUSTOM_WITH_BOOTLOADER])).not.toContainEqual({
      vendorId: 0x1234,
      productId: 0x9999,
      usagePage: 0x008c,
    });
  });
});
