import {
  FLASH_BACKUP_RECEIPT_FORMAT,
  FLASH_BACKUP_RECEIPT_VERSION,
  FlashBackupReceiptSchema,
  MAX_BACKUP_RECEIPT_BYTES,
  type FlashBackupReceipt,
} from '../../domain/firmware';
import { bytesEqual, sha256Hex } from '../onboard/sha256';
import { FULL_FLASH_IMAGE_SIZE, TAIL_LENGTH, TAIL_OFFSET } from './image';

export const FLASH_BACKUP_APP_VERSION = '2.3.0';
export const FLASH_BACKUP_NOTE =
  'Application footprint only. The bootloader region 0x0000-0x5FFF and regions at or above 0x19000 are not included and were not written.';

export function flashBackupFileStem(manifestId: string, timestamp: Date = new Date()): string {
  const safeId = manifestId.replace(/[^a-z0-9-]/gi, '-');
  const stamp = timestamp.toISOString().replace(/[:.]/g, '-');
  return `u2c-stock-flash-${safeId}-${stamp}`;
}

export function flashBackupFilename(manifestId: string, timestamp: Date = new Date()): string {
  return `${flashBackupFileStem(manifestId, timestamp)}.bin`;
}

export function flashBackupReceiptFilename(manifestId: string, timestamp: Date = new Date()): string {
  return `${flashBackupFileStem(manifestId, timestamp)}.json`;
}

export interface FlashBackupReceiptInput {
  manifestId: string;
  image: Uint8Array;
  fileName: string;
  controller: { vendorId: number; productId: number; productName: string };
  bootloader: {
    vendorId: number;
    productId: number;
    usagePage: number;
    identity: number;
    normalVendorId: number;
    normalProductId: number;
  };
  createdAt?: Date;
  appVersion?: string;
}

export async function buildFlashBackupReceipt(
  input: FlashBackupReceiptInput,
): Promise<{ receipt: FlashBackupReceipt; image: Uint8Array }> {
  if (input.image.length !== FULL_FLASH_IMAGE_SIZE) {
    throw new Error('Stock flash image must be exactly 0x13000 bytes.');
  }
  const image = Uint8Array.from(input.image);
  const createdAt = input.createdAt ?? new Date();
  const sha256 = await sha256Hex(image);
  const payloadSha256 = await sha256Hex(image.slice(0, TAIL_OFFSET));
  const tailSha256 = await sha256Hex(image.slice(TAIL_OFFSET, TAIL_OFFSET + TAIL_LENGTH));
  const receipt: FlashBackupReceipt = {
    format: FLASH_BACKUP_RECEIPT_FORMAT,
    version: FLASH_BACKUP_RECEIPT_VERSION,
    createdAt: createdAt.toISOString(),
    appVersion: input.appVersion ?? FLASH_BACKUP_APP_VERSION,
    manifestId: input.manifestId,
    controller: input.controller,
    bootloader: input.bootloader,
    flash: {
      start: 0x6000,
      length: 0x13000,
      sectorSize: 0x1000,
      sectorCount: 19,
    },
    fileName: input.fileName,
    sha256,
    payloadSha256,
    tailSha256,
    note: FLASH_BACKUP_NOTE,
  };
  return { receipt: FlashBackupReceiptSchema.parse(receipt), image };
}

export function serializeFlashBackupReceipt(receipt: FlashBackupReceipt): string {
  return JSON.stringify(receipt, null, 2);
}

export type ParsedReceiptResult =
  | { ok: true; receipt: FlashBackupReceipt }
  | { ok: false; reason: string };

export function parseFlashBackupReceipt(text: string): ParsedReceiptResult {
  if (typeof text !== 'string' || text.length === 0) {
    return { ok: false, reason: 'Backup receipt file is empty.' };
  }
  if (new TextEncoder().encode(text).length > MAX_BACKUP_RECEIPT_BYTES) {
    return { ok: false, reason: 'Backup receipt file is larger than 64 KiB.' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'Backup receipt file is not valid JSON.' };
  }
  const parsed = FlashBackupReceiptSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'Backup receipt does not match the open2c-flash-backup-receipt v1 schema.',
    };
  }
  return { ok: true, receipt: parsed.data };
}

export interface VerifyBackupFileInput {
  bytes: Uint8Array;
  expectedSha256: string;
  receipt?: FlashBackupReceipt | null;
}

export type VerifyBackupFileResult =
  | { ok: true; sha256: string }
  | { ok: false; reason: string };

/** Re-verifies a re-selected Stage 1 .bin against the session image and receipt. */
export async function verifyFlashBackupFile(
  input: VerifyBackupFileInput,
): Promise<VerifyBackupFileResult> {
  if (input.bytes.length !== FULL_FLASH_IMAGE_SIZE) {
    return {
      ok: false,
      reason: `Backup file must be exactly 0x13000 bytes. Got ${input.bytes.length} bytes.`,
    };
  }
  const sha256 = await sha256Hex(input.bytes);
  if (sha256 !== input.expectedSha256) {
    return {
      ok: false,
      reason: 'The selected backup SHA-256 does not match the Stage 1 readback.',
    };
  }
  if (input.receipt && input.receipt.sha256 !== sha256) {
    return {
      ok: false,
      reason: 'The selected backup SHA-256 does not match the receipt SHA-256.',
    };
  }
  return { ok: true, sha256 };
}

export function flashBackupBytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return bytesEqual(left, right);
}
