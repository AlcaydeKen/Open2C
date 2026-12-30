import { z } from 'zod';
import { validateCustomPoints } from './curves';
import { BUTTON_IDS, type ButtonId } from './input';

export const PROFILE_NAME_MAX = 60;
export const PROFILE_EXPORT_FORMAT = 'open2c-profiles';
export const PROFILE_EXPORT_VERSION = 1;
export const MAX_IMPORT_PROFILES = 100;

export const CurvePointSchema = z.strictObject({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const TriggerCurveSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('linear') }),
  z.strictObject({ kind: z.literal('aggressive') }),
  z.strictObject({ kind: z.literal('progressive') }),
  z.strictObject({
    kind: z.literal('custom'),
    points: z.array(CurvePointSchema).superRefine((points, ctx) => {
      const issue = validateCustomPoints(points);
      if (issue) {
        ctx.addIssue({
          code: 'custom',
          message: issue.message,
          path: issue.index !== undefined ? [issue.index] : [],
        });
      }
    }),
  }),
]);

export const ButtonIdSchema = z.enum(BUTTON_IDS as [ButtonId, ...ButtonId[]]);

export const RemapEntrySchema = z.strictObject({
  from: ButtonIdSchema,
  to: ButtonIdSchema,
});

export type RemapEntry = z.infer<typeof RemapEntrySchema>;

/** One-to-one button remap list. Identity entries are omitted. */
export const RemapSchema = z
  .array(RemapEntrySchema)
  .max(BUTTON_IDS.length)
  .superRefine((entries, ctx) => {
    const sources = new Set<ButtonId>();
    const targets = new Set<ButtonId>();
    entries.forEach((entry, index) => {
      if (entry.from === entry.to) {
        ctx.addIssue({
          code: 'custom',
          message: 'Identity remap entries are not allowed.',
          path: [index],
        });
      }
      if (sources.has(entry.from)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate remap source ${entry.from}.`,
          path: [index, 'from'],
        });
      }
      if (targets.has(entry.to)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate remap target ${entry.to}.`,
          path: [index, 'to'],
        });
      }
      sources.add(entry.from);
      targets.add(entry.to);
    });
  });

export const ProfileSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(PROFILE_NAME_MAX),
  curve: TriggerCurveSchema,
  remap: RemapSchema.optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Profile = z.infer<typeof ProfileSchema>;

export const ProfileExportFileSchema = z.strictObject({
  format: z.literal(PROFILE_EXPORT_FORMAT),
  version: z.literal(PROFILE_EXPORT_VERSION),
  exportedAt: z.iso.datetime(),
  profiles: z.array(ProfileSchema).max(MAX_IMPORT_PROFILES),
});

export type ProfileExportFile = z.infer<typeof ProfileExportFileSchema>;
