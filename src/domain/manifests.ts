import { z } from 'zod';

/** Shared limits and strict Zod schemas for declarative device manifests. Pure domain layer. */

export const MANIFEST_FORMAT = 'open2c-device-manifest';
export const MANIFEST_VERSION = 1;
export const MAX_MANIFEST_FILE_BYTES = 64 * 1024;
export const MAX_CUSTOM_MANIFESTS = 32;

const IdSchema = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Manifest id must be a lowercase slug.');

const HexCommandSchema = z
  .string()
  .min(2)
  .max(200)
  .refine((value) => {
    const clean = value.replace(/\s+/g, '');
    return clean.length >= 2 && clean.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(clean);
  }, 'commandHex must be even-length hex bytes.')
  .refine((value) => value.replace(/\s+/g, '').length / 2 <= 64, 'commandHex is longer than 64 bytes.');

const DisplayListSchema = z.array(z.string().min(1).max(200)).max(8);

export const ManifestProbeSchema = z.strictObject({
  id: z.enum(['identify', 'c1', 'read-config', 'read-only']),
  outputReportId: z.number().int().min(1).max(255),
  commandHex: HexCommandSchema,
  inputReportId: z.number().int().min(1).max(255),
  parser: z.enum(['u2c-identify', 'u2c-c1', 'hex-reply', 'none']),
  readOnly: z.literal(true),
});

export const ManifestSlotFieldSchema = z.strictObject({
  kind: z.enum(['trigger-range', 'byte']),
  offset: z.number().int().min(0).max(65535),
  length: z.number().int().min(1).max(8),
});

export const ManifestSlotSchema = z.strictObject({
  nameOffset: z.number().int().min(0).max(65535),
  nameLength: z.number().int().min(1).max(64),
  nameEncoding: z.enum(['utf16be', 'ascii']),
  fields: z.array(ManifestSlotFieldSchema).max(8),
});

export const ManifestOnboardSchema = z.strictObject({
  recordLength: z.number().int().min(1).max(65535),
  slotCount: z.number().int().min(1).max(8),
  slots: z.array(ManifestSlotSchema).min(1).max(8),
  maxChunkBytes: z.number().int().min(1).max(45).optional(),
});

/** Bootloader probe ids. Bootloader probes are always read-only. */
export const BOOTLOADER_PROBE_IDS = ['bootloader-identify', 'bootloader-info'] as const;

/** First-byte command ids rejected in bootloader probes (erase, program, flash). */
export const BOOTLOADER_FORBIDDEN_COMMAND_IDS: readonly number[] = [0x02, 0x03, 0x05, 0xa1, 0xa2, 0xa3];

function firstCommandByte(hex: string): number {
  const clean = hex.replace(/\s+/g, '');
  return Number.parseInt(clean.slice(0, 2), 16);
}

export const ManifestBootloaderProbeSchema = z
  .strictObject({
    id: z.enum(BOOTLOADER_PROBE_IDS),
    outputReportId: z.number().int().min(1).max(255),
    commandHex: HexCommandSchema,
    inputReportId: z.number().int().min(1).max(255),
    parser: z.enum(['hex-reply', 'none']),
    readOnly: z.literal(true),
  })
  .superRefine((probe, ctx) => {
    if (BOOTLOADER_FORBIDDEN_COMMAND_IDS.includes(firstCommandByte(probe.commandHex))) {
      ctx.addIssue({
        code: 'custom',
        path: ['commandHex'],
        message: 'Bootloader probes must not use erase, program, or flash command ids.',
      });
    }
  });

export const ManifestBootloaderEntryStepSchema = z.strictObject({
  label: z.string().min(1).max(120),
  detail: z.string().min(1).max(200),
  holdMs: z.number().int().min(0).max(30000).optional(),
  releaseAll: z.boolean().optional(),
});

export const ManifestBootloaderDisplaySchema = z.strictObject({
  protocolSummary: z.string().min(1).max(400).optional(),
  backupNotes: DisplayListSchema.optional(),
  recoveryNotes: DisplayListSchema.optional(),
  safety: DisplayListSchema.optional(),
});

export const ManifestBootloaderSchema = z.strictObject({
  bootloaderPid: z.number().int().min(0).max(0xffff),
  usagePage: z.number().int().min(0).max(0xffff),
  entryComboSteps: z.array(ManifestBootloaderEntryStepSchema).min(1).max(8),
  restoreProtocolVerified: z.boolean(),
  firmwareFlasherVerified: z.boolean().optional(),
  probes: z.array(ManifestBootloaderProbeSchema).max(4).optional(),
  display: ManifestBootloaderDisplaySchema.optional(),
});

export const ManifestDisplaySchema = z.strictObject({
  connectionModes: z.array(z.string().min(1).max(60)).max(4).optional(),
  protocolSummary: z.string().min(1).max(400).optional(),
  telemetry: DisplayListSchema.optional(),
  preview: DisplayListSchema.optional(),
  onboardWrites: DisplayListSchema.optional(),
  limitations: DisplayListSchema.optional(),
  safety: DisplayListSchema.optional(),
});

export const ManifestMatchSchema = z.strictObject({
  vendorId: z.number().int().min(0).max(0xffff),
  productIds: z.array(z.number().int().min(0).max(0xffff)).min(1).max(8).optional(),
  usagePages: z.array(z.number().int().min(0).max(0xffff)).min(1).max(8).optional(),
  /** Optional WebHID picker filters. Defaults to usagePages when omitted. */
  filterUsagePages: z.array(z.number().int().min(0).max(0xffff)).min(1).max(8).optional(),
  requireGamepadCollection: z.boolean().optional(),
  fallback: z.boolean().optional(),
});

export const ManifestCapabilitiesSchema = z.strictObject({
  readVerified: z.boolean(),
  writeVerified: z.boolean(),
  readOnlyProbes: z.boolean(),
  telemetry: z.boolean(),
});

function checkOnboardRanges(
  manifest: { onboard?: z.infer<typeof ManifestOnboardSchema> },
  ctx: z.RefinementCtx,
): void {
  const onboard = manifest.onboard;
  if (!onboard) {
    return;
  }
  if (onboard.slots.length !== onboard.slotCount) {
    ctx.addIssue({
      code: 'custom',
      path: ['onboard', 'slots'],
      message: 'onboard.slots must match onboard.slotCount.',
    });
    return;
  }
  const ranges: Array<{ start: number; end: number }> = [];
  const addRange = (start: number, length: number, path: (string | number)[]) => {
    if (start + length > onboard.recordLength) {
      ctx.addIssue({
        code: 'custom',
        path,
        message: 'Field range extends past onboard.recordLength.',
      });
      return;
    }
    const end = start + length;
    if (ranges.some((range) => start < range.end && end > range.start)) {
      ctx.addIssue({
        code: 'custom',
        path,
        message: 'Allowlist fields must not overlap.',
      });
      return;
    }
    ranges.push({ start, end });
  };
  onboard.slots.forEach((slot, slotIndex) => {
    addRange(slot.nameOffset, slot.nameLength, ['onboard', 'slots', slotIndex, 'nameOffset']);
    slot.fields.forEach((field, fieldIndex) => {
      addRange(field.offset, field.length, ['onboard', 'slots', slotIndex, 'fields', fieldIndex]);
    });
  });
}

export const DeviceManifestSchema = z
  .strictObject({
    format: z.literal(MANIFEST_FORMAT),
    version: z.literal(MANIFEST_VERSION),
    id: IdSchema,
    name: z.string().min(1).max(80),
    evidence: z.enum(['hardware-verified', 'protocol-reference', 'generated-draft', 'fallback']),
    origin: z.enum(['builtin', 'custom']),
    match: ManifestMatchSchema,
    capabilities: ManifestCapabilitiesSchema,
    writeReason: z.string().min(1).max(200).optional(),
    probes: z.array(ManifestProbeSchema).max(4).optional(),
    onboard: ManifestOnboardSchema.optional(),
    bootloader: ManifestBootloaderSchema.optional(),
    display: ManifestDisplaySchema.optional(),
  })
  .superRefine((manifest, ctx) => {
    if (manifest.origin === 'custom' && manifest.capabilities.writeVerified) {
      ctx.addIssue({
        code: 'custom',
        path: ['capabilities', 'writeVerified'],
        message: 'Custom manifests must not set writeVerified.',
      });
    }
    if (manifest.match.fallback && manifest.origin === 'custom') {
      ctx.addIssue({
        code: 'custom',
        path: ['match', 'fallback'],
        message: 'Custom manifests must not claim the fallback driver.',
      });
    }
    if (manifest.bootloader) {
      if (manifest.origin === 'custom' && manifest.bootloader.restoreProtocolVerified) {
        ctx.addIssue({
          code: 'custom',
          path: ['bootloader', 'restoreProtocolVerified'],
          message: 'Custom manifests must not set restoreProtocolVerified.',
        });
      }
      if (manifest.evidence !== 'hardware-verified' && manifest.bootloader.restoreProtocolVerified) {
        ctx.addIssue({
          code: 'custom',
          path: ['bootloader', 'restoreProtocolVerified'],
          message: 'restoreProtocolVerified requires hardware-verified evidence.',
        });
      }
      if (manifest.origin === 'custom' && manifest.bootloader.firmwareFlasherVerified) {
        ctx.addIssue({
          code: 'custom',
          path: ['bootloader', 'firmwareFlasherVerified'],
          message: 'Custom manifests must not set firmwareFlasherVerified.',
        });
      }
      if (
        manifest.evidence !== 'hardware-verified' &&
        manifest.bootloader.firmwareFlasherVerified
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['bootloader', 'firmwareFlasherVerified'],
          message: 'firmwareFlasherVerified requires hardware-verified evidence.',
        });
      }
      if (manifest.match.fallback) {
        ctx.addIssue({
          code: 'custom',
          path: ['bootloader'],
          message: 'Fallback manifests must not declare a bootloader.',
        });
      }
    }
    checkOnboardRanges(manifest, ctx);
  });

export type DeviceManifest = z.infer<typeof DeviceManifestSchema>;
export type DeviceManifestProbe = z.infer<typeof ManifestProbeSchema>;
export type DeviceManifestOnboard = z.infer<typeof ManifestOnboardSchema>;
export type DeviceManifestBootloader = z.infer<typeof ManifestBootloaderSchema>;
export type DeviceManifestDisplay = z.infer<typeof ManifestDisplaySchema>;

export function formatVidPid(vendorId: number, productId: number): string {
  return `${vendorId.toString(16).toUpperCase().padStart(4, '0')}:${productId
    .toString(16)
    .toUpperCase()
    .padStart(4, '0')}`;
}
