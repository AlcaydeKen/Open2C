import type { BackupController } from '../../domain/onboard';
import {
  U2_CONFIG_RECORD_LENGTH,
  U2_MACRO_AREA_SIZE,
  U2_SLOT_COUNT,
  isUltimate2WritableOffset,
  profileNameOffset,
  triggerRangeOffset,
} from '../protocol/ultimate2';
import { createOnboardBackup, type CreateBackupInput } from './backup';
import type { OnboardBackup } from '../../domain/onboard';

export const U2_CONFIG_SECTION_ID = 'config';

export interface Ultimate2BackupManifestEntry {
  id: string;
  offset: number;
  length: number;
}

/** Full coverage: config record plus every macro area the write can touch. */
export function ultimate2BackupManifest(options: { includeMacros?: boolean } = {}): Ultimate2BackupManifestEntry[] {
  const entries: Ultimate2BackupManifestEntry[] = [
    { id: U2_CONFIG_SECTION_ID, offset: 0, length: U2_CONFIG_RECORD_LENGTH },
  ];
  if (options.includeMacros) {
    for (let slot = 0; slot < U2_SLOT_COUNT; slot += 1) {
      entries.push({
        id: `macro-${slot}`,
        offset: slot * U2_MACRO_AREA_SIZE,
        length: U2_MACRO_AREA_SIZE,
      });
    }
  }
  return entries;
}

/** Human label for an allowlisted offset, used by the diff table. */
export function ultimate2FieldFor(offset: number): string {
  for (let slot = 0; slot < U2_SLOT_COUNT; slot += 1) {
    const nameStart = profileNameOffset(slot);
    if (offset >= nameStart && offset < nameStart + 32) {
      return `Slot ${slot + 1} profile name`;
    }
    const rangeStart = triggerRangeOffset(slot);
    if (offset >= rangeStart && offset < rangeStart + 4) {
      return `Slot ${slot + 1} trigger range`;
    }
  }
  return 'Protected bytes';
}

export const ultimate2Allowlist = isUltimate2WritableOffset;

export interface Ultimate2BackupInput {
  controller: BackupController;
  descriptorSha256: string;
  config: Uint8Array;
  macroAreas?: ReadonlyArray<{ id: string; offset: number; data: Uint8Array }>;
  now?: Date;
}

export async function createUltimate2Backup(input: Ultimate2BackupInput): Promise<OnboardBackup> {
  if (input.config.length !== U2_CONFIG_RECORD_LENGTH) {
    throw new Error('The Ultimate 2 config record must be 1592 bytes.');
  }
  const sections: CreateBackupInput['sections'][number][] = [
    { id: U2_CONFIG_SECTION_ID, offset: 0, data: input.config },
  ];
  for (const macro of input.macroAreas ?? []) {
    sections.push({ id: macro.id, offset: macro.offset, data: macro.data });
  }
  return createOnboardBackup({
    driverId: '8bitdo-u2-wireless',
    controller: input.controller,
    descriptorSha256: input.descriptorSha256,
    sections,
    now: input.now,
  });
}
