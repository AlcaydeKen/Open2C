import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  BackupSchema,
  MAX_BACKUP_DECODED_BYTES,
  type BackupController,
  type BackupSectionInput,
  type OnboardBackup,
} from '../../domain/onboard';
import { base64ToBytes, bytesToBase64, bytesEqual, sha256Hex } from './sha256';

export const APP_VERSION_LABEL = '2.0.0';

export interface CreateBackupInput {
  driverId: string;
  controller: BackupController;
  descriptorSha256: string;
  sections: readonly BackupSectionInput[];
  appVersion?: string;
  now?: Date;
}

/** Root digest over section ids, offsets, and data bytes in declared order. */
async function computeRootDigest(
  sections: ReadonlyArray<{ id: string; offset: number; data: Uint8Array }>,
): Promise<string> {
  const chunks: Uint8Array[] = [];
  const encoder = new TextEncoder();
  for (const section of sections) {
    chunks.push(encoder.encode(`${section.id}:${section.offset}:${section.data.length}:`));
    chunks.push(section.data);
  }
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const combined = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    combined.set(chunk, cursor);
    cursor += chunk.length;
  }
  return sha256Hex(combined);
}

export async function createOnboardBackup(input: CreateBackupInput): Promise<OnboardBackup> {
  const sections: OnboardBackup['sections'] = [];
  const digestInput: Array<{ id: string; offset: number; data: Uint8Array }> = [];
  let totalBytes = 0;
  for (const section of input.sections) {
    const data = Uint8Array.from(section.data);
    totalBytes += data.length;
    if (totalBytes > MAX_BACKUP_DECODED_BYTES) {
      throw new Error('Backup exceeds the 8 MiB safety cap.');
    }
    digestInput.push({ id: section.id, offset: section.offset, data });
    sections.push({
      id: section.id,
      offset: section.offset,
      length: data.length,
      encoding: 'base64',
      data: bytesToBase64(data),
      sha256: await sha256Hex(data),
    });
  }
  const root = await computeRootDigest(digestInput);
  const backup: OnboardBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: (input.now ?? new Date()).toISOString(),
    appVersion: input.appVersion ?? APP_VERSION_LABEL,
    driverId: input.driverId,
    controller: input.controller,
    descriptorSha256: input.descriptorSha256,
    coverage: 'full',
    sections,
    sha256: root,
  };
  return BackupSchema.parse(backup);
}

export type ParsedBackupResult =
  | { ok: true; backup: OnboardBackup; sections: Record<string, Uint8Array> }
  | { ok: false; reason: string };

/** Strictly validates a backup file and recomputes every hash. */
export async function parseOnboardBackupText(text: string): Promise<ParsedBackupResult> {
  if (typeof text !== 'string' || text.length === 0) {
    return { ok: false, reason: 'Backup file is empty.' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'Backup file is not valid JSON.' };
  }
  const parsed = BackupSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: 'Backup file does not match the open2c-backup v1 schema.' };
  }
  const backup = parsed.data;
  const sections: Record<string, Uint8Array> = {};
  const ordered: Array<{ id: string; offset: number; data: Uint8Array }> = [];
  let totalBytes = 0;
  for (const section of backup.sections) {
    const data = base64ToBytes(section.data);
    if (!data) {
      return { ok: false, reason: `Backup section "${section.id}" has invalid base64 data.` };
    }
    if (data.length !== section.length) {
      return { ok: false, reason: `Backup section "${section.id}" is truncated.` };
    }
    totalBytes += data.length;
    if (totalBytes > MAX_BACKUP_DECODED_BYTES) {
      return { ok: false, reason: 'Backup exceeds the 8 MiB safety cap.' };
    }
    if (section.offset + section.length > MAX_BACKUP_DECODED_BYTES) {
      return { ok: false, reason: `Backup section "${section.id}" is out of range.` };
    }
    const digest = await sha256Hex(data);
    if (digest !== section.sha256) {
      return { ok: false, reason: `Backup section "${section.id}" failed its SHA-256 check.` };
    }
    if (sections[section.id]) {
      return { ok: false, reason: `Backup has duplicate section "${section.id}".` };
    }
    sections[section.id] = data;
    ordered.push({ id: section.id, offset: section.offset, data });
  }
  const root = await computeRootDigest(ordered);
  if (root !== backup.sha256) {
    return { ok: false, reason: 'Backup file failed the root SHA-256 check.' };
  }
  return { ok: true, backup, sections };
}

export function serializeOnboardBackup(backup: OnboardBackup): string {
  return JSON.stringify(backup, null, 2);
}

export function backupFilename(
  driverId: string,
  firmwareLabel: string,
  timestamp: Date = new Date(),
): string {
  const safeDriver = driverId.replace(/[^a-z0-9-]/gi, '-');
  const safeFirmware = firmwareLabel.replace(/[^a-z0-9.-]/gi, '-');
  const stamp = timestamp.toISOString().replace(/[:.]/g, '-');
  return `open2c-backup-${safeDriver}-${safeFirmware}-${stamp}.json`;
}

export interface BackupMatchResult {
  matches: boolean;
  reason?: string;
}

/** Compares the re-verified backup sections with the current device read. */
export function compareBackupToCurrent(
  backupSections: Record<string, Uint8Array>,
  current: Record<string, Uint8Array>,
): BackupMatchResult {
  const backupKeys = Object.keys(backupSections);
  const currentKeys = Object.keys(current);
  if (backupKeys.length !== currentKeys.length) {
    return { matches: false, reason: 'The backup section list does not match the current read.' };
  }
  for (const key of backupKeys) {
    if (!current[key]) {
      return { matches: false, reason: `The current read is missing section "${key}".` };
    }
    if (!bytesEqual(backupSections[key], current[key])) {
      return { matches: false, reason: `The current controller record differs from the backup in "${key}".` };
    }
  }
  return { matches: true };
}
