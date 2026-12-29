import { z } from 'zod';
import { validateCustomPoints } from './curves';

export const PROFILE_NAME_MAX = 60;

export const CurvePointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const TriggerCurveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('linear') }),
  z.object({ kind: z.literal('aggressive') }),
  z.object({ kind: z.literal('progressive') }),
  z.object({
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

export const ProfileSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(PROFILE_NAME_MAX),
  curve: TriggerCurveSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Profile = z.infer<typeof ProfileSchema>;
