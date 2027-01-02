/**
 * Firmware image parsing, validation, target assembly, and sector diff.
 * Pure TypeScript. Input bytes are untrusted until every check passes.
 */

import type { FirmwareAllowlistEntry } from './allowlist';
import {
  APPLICATION_START,
  APPLICATION_SIZE,
  PAYLOAD_SIZE,
  SECTOR_COUNT,
  SECTOR_SIZE,
  TAIL_SIZE,
} from './firewall';

export const FULL_FLASH_IMAGE_SIZE = APPLICATION_SIZE;
export const APP_PAYLOAD_SIZE = PAYLOAD_SIZE;
export const TAIL_LENGTH = TAIL_SIZE;
export const DAT_IMAGE_SIZE = 0x1241c;
export const DAT_HEADER_LENGTH = 0x1c;
export const TAIL_OFFSET = APP_PAYLOAD_SIZE;
export const TELINK_MAGIC_OFFSET = 8;
export const IMAGE_SIZE_OFFSET = 24;
export const MAX_FIRMWARE_FILE_BYTES = 1024 * 1024;

export type FirmwareContainer = 'bin-full' | 'bin-app' | 'dat';

export interface DatHeader {
  version: number;
  flashAddress: number;
  payloadLength: number;
  productId: number;
  chipText: string;
  revision: number;
  reserved: number;
}

export interface ParsedFirmwareImage {
  container: FirmwareContainer;
  fileSize: number;
  payload: Uint8Array;
  payloadOffsetInFile: number;
  tail: Uint8Array | null;
  datHeader: DatHeader | null;
  imageSize: number;
}

export type FirmwareImageParseResult =
  | { ok: true; image: ParsedFirmwareImage }
  | { ok: false; reason: string };

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readAsciiChipText(bytes: Uint8Array, offset: number): string {
  let text = '';
  for (let index = 0; index < 4; index += 1) {
    const code = bytes[offset + index];
    text += code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : '?';
  }
  return text;
}

function telinkMagicValid(payload: Uint8Array): boolean {
  return (
    payload[TELINK_MAGIC_OFFSET] === 0x4b &&
    payload[TELINK_MAGIC_OFFSET + 1] === 0x4e &&
    payload[TELINK_MAGIC_OFFSET + 2] === 0x4c &&
    payload[TELINK_MAGIC_OFFSET + 3] === 0x54
  );
}

function parseDatHeader(bytes: Uint8Array): { ok: true; header: DatHeader } | { ok: false; reason: string } {
  const header: DatHeader = {
    version: readU32LE(bytes, 0x00),
    flashAddress: readU32LE(bytes, 0x04),
    payloadLength: readU32LE(bytes, 0x08),
    productId: readU32LE(bytes, 0x0c),
    chipText: readAsciiChipText(bytes, 0x10),
    revision: readU32LE(bytes, 0x14),
    reserved: readU32LE(bytes, 0x18),
  };
  if (header.flashAddress !== APPLICATION_START) {
    return {
      ok: false,
      reason: `Vendor .dat flash address 0x${header.flashAddress.toString(16).toUpperCase()} is not 0x6000.`,
    };
  }
  if (header.payloadLength !== APP_PAYLOAD_SIZE) {
    return {
      ok: false,
      reason: `Vendor .dat payload length 0x${header.payloadLength.toString(16).toUpperCase()} is not 0x12400.`,
    };
  }
  if (header.productId === 0x301c) {
    return {
      ok: false,
      reason:
        'This image targets the 2.4 GHz dongle bootloader (0x301C). Open2C flashes only the controller (0x301B).',
    };
  }
  if (header.productId !== 0x301b) {
    return {
      ok: false,
      reason: `Vendor .dat product id 0x${header.productId.toString(16).toUpperCase()} is not the Ultimate 2C controller (0x301B).`,
    };
  }
  return { ok: true, header };
}

/** Parses a full .bin (0x13000), app-only .bin (0x12400), or vendor .dat (0x1241C). */
export function parseFirmwareImage(bytes: Uint8Array): FirmwareImageParseResult {
  if (!bytes || bytes.length === 0) {
    return { ok: false, reason: 'Firmware image file is empty.' };
  }
  if (bytes.length > MAX_FIRMWARE_FILE_BYTES) {
    return { ok: false, reason: 'Firmware image file is larger than 1 MiB.' };
  }

  let container: FirmwareContainer;
  let payload: Uint8Array;
  let payloadOffsetInFile: number;
  let tail: Uint8Array | null = null;
  let datHeader: DatHeader | null = null;

  if (bytes.length === FULL_FLASH_IMAGE_SIZE) {
    container = 'bin-full';
    payload = Uint8Array.from(bytes.slice(0, APP_PAYLOAD_SIZE));
    payloadOffsetInFile = 0;
    tail = Uint8Array.from(bytes.slice(TAIL_OFFSET, TAIL_OFFSET + TAIL_SIZE));
  } else if (bytes.length === APP_PAYLOAD_SIZE) {
    container = 'bin-app';
    payload = Uint8Array.from(bytes);
    payloadOffsetInFile = 0;
  } else if (bytes.length === DAT_IMAGE_SIZE) {
    const headerResult = parseDatHeader(bytes);
    if (!headerResult.ok) {
      return headerResult;
    }
    container = 'dat';
    datHeader = headerResult.header;
    payloadOffsetInFile = DAT_HEADER_LENGTH;
    payload = Uint8Array.from(bytes.slice(DAT_HEADER_LENGTH));
  } else {
    return {
      ok: false,
      reason: `Unsupported firmware image size ${bytes.length} bytes. Expected 77824 (0x13000), 74752 (0x12400), or 74780 (0x1241C).`,
    };
  }

  if (payload.length !== APP_PAYLOAD_SIZE) {
    return { ok: false, reason: 'Firmware application payload is not exactly 0x12400 bytes.' };
  }
  if (!telinkMagicValid(payload)) {
    return { ok: false, reason: 'Firmware payload is missing the Telink KNLT header at offset 8.' };
  }

  return {
    ok: true,
    image: {
      container,
      fileSize: bytes.length,
      payload,
      payloadOffsetInFile,
      tail,
      datHeader,
      imageSize: readU32LE(payload, IMAGE_SIZE_OFFSET),
    },
  };
}

export type HeaderCheckResult = { ok: true } | { ok: false; reason: string };

/** Applies allowlist-declared header rules on top of structural checks. */
export function headerChecksMatch(
  entry: FirmwareAllowlistEntry,
  image: ParsedFirmwareImage,
): HeaderCheckResult {
  const checks = entry.headerChecks;
  if (entry.container === 'dat') {
    if (image.container !== 'dat' || !image.datHeader) {
      return {
        ok: false,
        reason: `Allowlist entry ${entry.id} requires a vendor .dat container.`,
      };
    }
    if (checks.version !== undefined && image.datHeader.version !== checks.version) {
      return {
        ok: false,
        reason: `Firmware version ${image.datHeader.version} does not match allowlisted version ${checks.version}.`,
      };
    }
    if (image.datHeader.flashAddress !== checks.flashAddress) {
      return { ok: false, reason: 'Firmware flash address does not match the allowlist entry.' };
    }
    if (image.datHeader.payloadLength !== checks.payloadLength) {
      return { ok: false, reason: 'Firmware payload length does not match the allowlist entry.' };
    }
    if (image.datHeader.productId !== checks.productId) {
      return { ok: false, reason: 'Firmware product id does not match the allowlist entry.' };
    }
  } else if (image.container === 'dat') {
    return {
      ok: false,
      reason: `Allowlist entry ${entry.id} requires a raw .bin image.`,
    };
  }

  const magic = String.fromCharCode(
    image.payload[TELINK_MAGIC_OFFSET],
    image.payload[TELINK_MAGIC_OFFSET + 1],
    image.payload[TELINK_MAGIC_OFFSET + 2],
    image.payload[TELINK_MAGIC_OFFSET + 3],
  );
  if (magic !== checks.telinkMagic) {
    return {
      ok: false,
      reason: `Firmware header magic ${JSON.stringify(magic)} does not match ${checks.telinkMagic}.`,
    };
  }
  if (checks.imageSize !== undefined && image.imageSize !== checks.imageSize) {
    return {
      ok: false,
      reason: `Firmware image size 0x${image.imageSize.toString(16).toUpperCase()} does not match allowlisted 0x${checks.imageSize.toString(16).toUpperCase()}.`,
    };
  }
  return { ok: true };
}

export type AssembleFlashImageResult =
  | { ok: true; image: Uint8Array }
  | { ok: false; reason: string };

/**
 * Builds the 0x13000-byte target flash image. App-only images reuse the
 * verified Stage 1 tail for 0x18400..0x18FFF.
 */
export function assembleFlashImage(
  image: ParsedFirmwareImage,
  stage1Tail: Uint8Array | null,
): AssembleFlashImageResult {
  const full = new Uint8Array(FULL_FLASH_IMAGE_SIZE);
  full.set(image.payload, 0);
  if (image.container === 'bin-full') {
    if (!image.tail || image.tail.length !== TAIL_SIZE) {
      return { ok: false, reason: 'Full .bin image is missing its 0xC00 tail.' };
    }
    full.set(image.tail, TAIL_OFFSET);
    return { ok: true, image: full };
  }
  if (!stage1Tail || stage1Tail.length !== TAIL_SIZE) {
    return {
      ok: false,
      reason:
        'This image has no tail. Verify a Stage 1 stock backup first so the 0xC00 tail can be reused.',
    };
  }
  full.set(stage1Tail, TAIL_OFFSET);
  return { ok: true, image: full };
}

export interface SectorDiffPreviewByte {
  offset: number;
  currentByte: number;
  targetByte: number;
}

export interface SectorDiffRow {
  index: number;
  address: number;
  changedBytes: number;
  state: 'unchanged' | 'erase + program';
  preview: SectorDiffPreviewByte[];
}

export interface FlashDiff {
  sectors: SectorDiffRow[];
  changedSectors: SectorDiffRow[];
  totalChangedBytes: number;
  firstChangedOffset: number | null;
  lastChangedOffset: number | null;
  byteDiffs: SectorDiffPreviewByte[];
  byteDiffsTruncated: boolean;
}

const MAX_SECTOR_PREVIEW_BYTES = 4;
const MAX_DIFF_DETAIL_BYTES = 128;

/** Compares two full 0x13000 flash images and reports aligned sectors. */
export function computeFlashDiff(current: Uint8Array, target: Uint8Array): FlashDiff {
  if (current.length !== FULL_FLASH_IMAGE_SIZE || target.length !== FULL_FLASH_IMAGE_SIZE) {
    throw new Error('Flash images must be exactly 0x13000 bytes.');
  }
  const sectors: SectorDiffRow[] = [];
  let totalChangedBytes = 0;
  let firstChangedOffset: number | null = null;
  let lastChangedOffset: number | null = null;
  const byteDiffs: SectorDiffPreviewByte[] = [];
  let byteDiffsTruncated = false;

  for (let index = 0; index < SECTOR_COUNT; index += 1) {
    const sectorStart = index * SECTOR_SIZE;
    const sectorEnd = sectorStart + SECTOR_SIZE;
    let changedBytes = 0;
    const preview: SectorDiffPreviewByte[] = [];
    for (let offset = sectorStart; offset < sectorEnd; offset += 1) {
      if (current[offset] === target[offset]) {
        continue;
      }
      changedBytes += 1;
      if (firstChangedOffset === null) {
        firstChangedOffset = APPLICATION_START + offset;
      }
      lastChangedOffset = APPLICATION_START + offset;
      const diffByte = {
        offset: APPLICATION_START + offset,
        currentByte: current[offset]!,
        targetByte: target[offset]!,
      };
      if (preview.length < MAX_SECTOR_PREVIEW_BYTES) {
        preview.push(diffByte);
      }
      if (byteDiffs.length < MAX_DIFF_DETAIL_BYTES) {
        byteDiffs.push(diffByte);
      } else {
        byteDiffsTruncated = true;
      }
    }
    totalChangedBytes += changedBytes;
    const row: SectorDiffRow = {
      index,
      address: APPLICATION_START + sectorStart,
      changedBytes,
      state: changedBytes > 0 ? 'erase + program' : 'unchanged',
      preview,
    };
    sectors.push(row);
  }

  const changedSectors = sectors.filter((row) => row.changedBytes > 0);
  return {
    sectors,
    changedSectors,
    totalChangedBytes,
    firstChangedOffset,
    lastChangedOffset,
    byteDiffs,
    byteDiffsTruncated,
  };
}

export function formatterOffset(address: number): string {
  return `0x${address.toString(16).toUpperCase().padStart(4, '0')}`;
}
