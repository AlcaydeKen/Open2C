import { z } from 'zod';
import { Sha256HexSchema } from './onboard';

/** Shared firmware flasher limits and strict Zod schemas. Pure domain layer. */

export const FLASH_BACKUP_RECEIPT_FORMAT = 'open2c-flash-backup-receipt';
export const FLASH_BACKUP_RECEIPT_VERSION = 1;
export const MAX_BACKUP_RECEIPT_BYTES = 64 * 1024;

export const FlashBackupReceiptSchema = z.strictObject({
  format: z.literal(FLASH_BACKUP_RECEIPT_FORMAT),
  version: z.literal(FLASH_BACKUP_RECEIPT_VERSION),
  createdAt: z.iso.datetime(),
  appVersion: z.string().min(1).max(40),
  manifestId: z.string().min(1).max(64),
  controller: z.strictObject({
    vendorId: z.number().int().min(0).max(0xffff),
    productId: z.number().int().min(0).max(0xffff),
    productName: z.string().min(1).max(120),
  }),
  bootloader: z.strictObject({
    vendorId: z.number().int().min(0).max(0xffff),
    productId: z.number().int().min(0).max(0xffff),
    usagePage: z.number().int().min(0).max(0xffff),
    identity: z.number().int().min(0).max(0xffff),
    normalVendorId: z.number().int().min(0).max(0xffff),
    normalProductId: z.number().int().min(0).max(0xffff),
  }),
  flash: z.strictObject({
    start: z.literal(0x6000),
    length: z.literal(0x13000),
    sectorSize: z.literal(0x1000),
    sectorCount: z.literal(19),
  }),
  fileName: z.string().min(1).max(200),
  sha256: Sha256HexSchema,
  payloadSha256: Sha256HexSchema,
  tailSha256: Sha256HexSchema,
  note: z.string().min(1).max(500),
});

export type FlashBackupReceipt = z.infer<typeof FlashBackupReceiptSchema>;
