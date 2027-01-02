import { describe, expect, it } from 'vitest';
import { DeviceManifestSchema, formatVidPid } from './manifests';

function baseCustom(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  };
}

describe('device manifest schema', () => {
  it('accepts a valid custom manifest with probes and onboard slots', () => {
    const parsed = DeviceManifestSchema.parse(
      baseCustom({
        probes: [
          {
            id: 'read-only',
            outputReportId: 0x81,
            commandHex: '05 00 21 01',
            inputReportId: 0x02,
            parser: 'hex-reply',
            readOnly: true,
          },
        ],
        onboard: {
          recordLength: 128,
          slotCount: 1,
          slots: [
            {
              nameOffset: 0,
              nameLength: 16,
              nameEncoding: 'ascii',
              fields: [{ kind: 'byte', offset: 32, length: 1 }],
            },
          ],
        },
      }),
    );
    expect(parsed.id).toBe('custom-test-pad');
    expect(parsed.probes).toHaveLength(1);
    expect(parsed.onboard?.recordLength).toBe(128);
  });

  it('rejects unknown keys and invalid hex commands', () => {
    expect(DeviceManifestSchema.safeParse({ ...baseCustom(), extra: true }).success).toBe(false);
    const badHex = baseCustom({
      probes: [
        {
          id: 'read-only',
          outputReportId: 0x81,
          commandHex: '05 0',
          inputReportId: 0x02,
          parser: 'hex-reply',
          readOnly: true,
        },
      ],
    });
    expect(DeviceManifestSchema.safeParse(badHex).success).toBe(false);
  });

  it('rejects onboard ranges past recordLength, overlaps, and slot count mismatches', () => {
    const outOfRange = baseCustom({
      onboard: {
        recordLength: 32,
        slotCount: 1,
        slots: [
          {
            nameOffset: 16,
            nameLength: 32,
            nameEncoding: 'utf16be',
            fields: [],
          },
        ],
      },
    });
    expect(DeviceManifestSchema.safeParse(outOfRange).success).toBe(false);

    const overlapping = baseCustom({
      onboard: {
        recordLength: 64,
        slotCount: 1,
        slots: [
          {
            nameOffset: 0,
            nameLength: 16,
            nameEncoding: 'utf16be',
            fields: [{ kind: 'byte', offset: 8, length: 4 }],
          },
        ],
      },
    });
    expect(DeviceManifestSchema.safeParse(overlapping).success).toBe(false);

    const mismatched = baseCustom({
      onboard: {
        recordLength: 64,
        slotCount: 2,
        slots: [
          {
            nameOffset: 0,
            nameLength: 16,
            nameEncoding: 'utf16be',
            fields: [],
          },
        ],
      },
    });
    expect(DeviceManifestSchema.safeParse(mismatched).success).toBe(false);
  });

  it('rejects custom manifests that claim writes or the fallback driver', () => {
    const writes = baseCustom({
      capabilities: {
        readVerified: true,
        writeVerified: true,
        readOnlyProbes: false,
        telemetry: true,
      },
    });
    expect(DeviceManifestSchema.safeParse(writes).success).toBe(false);

    const fallback = baseCustom({ match: { vendorId: 0, fallback: true } });
    expect(DeviceManifestSchema.safeParse(fallback).success).toBe(false);
  });

  it('accepts a hardware-verified built-in manifest with writeVerified true', () => {
    const builtin = baseCustom({
      id: 'fixture-builtin',
      origin: 'builtin',
      evidence: 'hardware-verified',
      capabilities: {
        readVerified: true,
        writeVerified: true,
        readOnlyProbes: false,
        telemetry: true,
      },
    });
    expect(DeviceManifestSchema.safeParse(builtin).success).toBe(true);
  });

  it('formats VID:PID values in uppercase hex', () => {
    expect(formatVidPid(0x2dc8, 0x310a)).toBe('2DC8:310A');
  });

  it('accepts firmwareFlasherVerified only for hardware-verified built-in bootloaders', () => {
    const bootloader = {
      bootloaderPid: 0x3208,
      usagePage: 0x008c,
      entryComboSteps: [{ label: 'Hold', detail: 'Connect wired USB.' }],
      restoreProtocolVerified: false,
    };
    const builtin = baseCustom({
      id: 'fixture-builtin',
      origin: 'builtin',
      evidence: 'hardware-verified',
      bootloader: { ...bootloader, firmwareFlasherVerified: true },
    });
    expect(DeviceManifestSchema.safeParse(builtin).success).toBe(true);

    const custom = baseCustom({
      bootloader: { ...bootloader, firmwareFlasherVerified: true },
    });
    expect(DeviceManifestSchema.safeParse(custom).success).toBe(false);

    const reference = baseCustom({
      id: 'fixture-reference',
      origin: 'builtin',
      evidence: 'protocol-reference',
      bootloader: { ...bootloader, firmwareFlasherVerified: true },
    });
    expect(DeviceManifestSchema.safeParse(reference).success).toBe(false);
  });
});
