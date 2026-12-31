import { z } from 'zod';

/** Shared onboard backup limits and strict Zod schemas. Pure domain layer. */

export const BACKUP_FORMAT = 'open2c-backup';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_DECODED_BYTES = 8 * 1024 * 1024;
export const MAX_BACKUP_SECTIONS = 64;

export const Sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/, 'Expected a lowercase SHA-256 hex digest.');

export const BackupControllerSchema = z.strictObject({
  vendorId: z.number().int().min(0).max(0xffff),
  productId: z.number().int().min(0).max(0xffff),
  productName: z.string().min(1).max(120),
  firmwareLabel: z.string().min(1).max(120),
  transport: z.enum(['usb', 'dongle', 'bootloader']),
});

export const BackupSectionSchema = z.strictObject({
  id: z.string().min(1).max(64),
  offset: z.number().int().min(0).max(MAX_BACKUP_DECODED_BYTES),
  length: z.number().int().min(0).max(MAX_BACKUP_DECODED_BYTES),
  encoding: z.literal('base64'),
  data: z.string().max(Math.ceil(MAX_BACKUP_DECODED_BYTES / 3) * 4 + 4),
  sha256: Sha256HexSchema,
});

export const BackupSchema = z
  .strictObject({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(BACKUP_VERSION),
    createdAt: z.iso.datetime(),
    appVersion: z.string().min(1).max(40),
    driverId: z.string().min(1).max(64),
    controller: BackupControllerSchema,
    descriptorSha256: Sha256HexSchema,
    coverage: z.literal('full'),
    sections: z.array(BackupSectionSchema).min(1).max(MAX_BACKUP_SECTIONS),
    sha256: Sha256HexSchema,
  });

export type BackupController = z.infer<typeof BackupControllerSchema>;
export type BackupSection = z.infer<typeof BackupSectionSchema>;
export type OnboardBackup = z.infer<typeof BackupSchema>;

export interface BackupSectionInput {
  id: string;
  offset: number;
  data: Uint8Array;
}

export interface OnboardOperationRecord {
  at: string;
  driverId: string;
  firmwareLabel: string;
  action: 'backup' | 'write' | 'restore' | 'cancel';
  result: 'ok' | 'blocked' | 'failed' | 'cancelled';
  changedBytes?: number;
  backupSha256?: string;
  currentSha256?: string;
  proposedSha256?: string;
  reason?: string;
}
