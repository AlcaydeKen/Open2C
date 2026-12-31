/**
 * 8BitDo Ultimate 2 Wireless config codec. Pure TypeScript, no DOM or React.
 * Public protocol reference pending G1 capture. Command bytes live only here.
 */

import type { CompiledMacroPayload } from '../../domain/macros';

export const U2_OUT_REPORT_ID = 0x81;
export const U2_IN_REPORT_ID = 0x02;
export const U2_PACKET_LENGTH = 64;
export const U2_PAYLOAD_LENGTH = 63;
export const U2_MAX_DATA_BYTES = 45;
export const U2_FRAME_MAGIC = 0x04;

export const U2_CMD_DEVICE_INFO = 0x0001;
export const U2_CMD_READ_CONFIG = 0x0002;
export const U2_CMD_WRITE_CONFIG = 0x0003;
export const U2_CMD_COMMIT_FLASH = 0x0004;
export const U2_CMD_PAUSE_INPUT = 0x0005;
export const U2_CMD_RESUME_INPUT = 0x0006;

export const U2_CMD_MACRO_READ = 0x0102;
export const U2_CMD_MACRO_WRITE = 0x0103;
export const U2_CMD_MACRO_ERASE = 0x0104;

export const U2_CONFIG_RECORD_LENGTH = 1592;
export const U2_SLOT_COUNT = 3;
export const U2_PROFILE_NAME_CHARS = 16;
export const U2_PROFILE_NAME_BYTES = U2_PROFILE_NAME_CHARS * 2;
export const U2_NAME_BASE_OFFSET = 16;
export const U2_NAME_STRIDE = 32;
export const U2_TRIGGER_BASE_OFFSET = 176;
export const U2_TRIGGER_STRIDE = 8;
export const U2_TRIGGER_RANGE_BYTES = 4;

export const U2_MACRO_AREA_SIZE = 4096;
export const U2_MACRO_TRANSFER_SIZE = 32;
export const U2_MACRO_AREAS = [0x102, 0x103, 0x104] as const;

export const U2_MACRO_MAX_STEPS = 32;
export const U2_MACRO_MAX_DURATION_FRAMES = 600;

export function crc16Modbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (let index = 0; index < data.length; index += 1) {
    crc ^= data[index];
    for (let bit = 0; bit < 8; bit += 1) {
      if (crc & 0x0001) {
        crc = (crc >>> 1) ^ 0xa001;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return crc & 0xffff;
}

function writeU16LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function writeU32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export interface Ultimate2RequestOptions {
  command: number;
  sub?: number;
  total?: number;
  offset?: number;
  data?: Uint8Array;
}

/**
 * Builds a 63-byte payload for output report 0x81 (report ID sent separately).
 * Layout: 04 | cmd u16 | sub u16 | len u16 | crc u16 | total u32 | offset u32 | data.
 */
export function buildUltimate2Request(options: Ultimate2RequestOptions): Uint8Array {
  const data = options.data ?? new Uint8Array(0);
  if (data.length > U2_MAX_DATA_BYTES) {
    throw new Error(`Ultimate 2 request data is longer than ${U2_MAX_DATA_BYTES} bytes.`);
  }
  const payload = new Uint8Array(U2_PAYLOAD_LENGTH);
  payload[0] = U2_FRAME_MAGIC;
  writeU16LE(payload, 1, options.command);
  writeU16LE(payload, 3, options.sub ?? 0);
  writeU16LE(payload, 5, data.length);
  writeU16LE(payload, 7, crc16Modbus(data));
  writeU32LE(payload, 9, options.total ?? 0);
  writeU32LE(payload, 13, options.offset ?? 0);
  payload.set(data, 17);
  return payload;
}

export interface Ultimate2Reply {
  marker: number;
  command: number;
  length: number;
  crc: number;
  crcValid: boolean;
  total: number;
  offset: number;
  data: Uint8Array;
}

/** Parses an input report 0x02 payload (without the report ID byte). */
export function parseUltimate2Reply(payload: Uint8Array): Ultimate2Reply | null {
  if (!payload || payload.length < 17) {
    return null;
  }
  if (payload[0] !== U2_FRAME_MAGIC) {
    return null;
  }
  const marker = readU16LE(payload, 1);
  if (marker !== 4) {
    return null;
  }
  const length = readU16LE(payload, 5);
  if (17 + length > payload.length) {
    return null;
  }
  const data = payload.slice(17, 17 + length);
  const crc = readU16LE(payload, 7);
  return {
    marker,
    command: readU16LE(payload, 3),
    length,
    crc,
    crcValid: crc16Modbus(data) === crc,
    total: readU32LE(payload, 9),
    offset: readU32LE(payload, 13),
    data,
  };
}

export interface Ultimate2TriggerRange {
  leftStart: number;
  leftEnd: number;
  rightStart: number;
  rightEnd: number;
}

export interface Ultimate2SlotConfig {
  index: number;
  name: string;
  nameOffset: number;
  triggerRangeOffset: number;
  triggerRange: Ultimate2TriggerRange;
}

function decodeUtf16BeName(record: Uint8Array, offset: number): string {
  let name = '';
  for (let index = 0; index < U2_PROFILE_NAME_CHARS; index += 1) {
    const code = (record[offset + index * 2] << 8) | record[offset + index * 2 + 1];
    if (code === 0) {
      break;
    }
    name += String.fromCharCode(code);
  }
  return name;
}

function encodeUtf16BeName(record: Uint8Array, offset: number, name: string): void {
  record.fill(0, offset, offset + U2_PROFILE_NAME_BYTES);
  for (let index = 0; index < name.length && index < U2_PROFILE_NAME_CHARS; index += 1) {
    const code = name.charCodeAt(index);
    record[offset + index * 2] = (code >>> 8) & 0xff;
    record[offset + index * 2 + 1] = code & 0xff;
  }
}

export function profileNameOffset(slotIndex: number): number {
  return U2_NAME_BASE_OFFSET + U2_NAME_STRIDE * slotIndex;
}

export function triggerRangeOffset(slotIndex: number): number {
  return U2_TRIGGER_BASE_OFFSET + U2_TRIGGER_STRIDE * slotIndex;
}

/** Allowlisted writable byte offsets. Every other byte is protected. */
export function isUltimate2WritableOffset(offset: number): boolean {
  if (!Number.isInteger(offset) || offset < 0) {
    return false;
  }
  for (let slot = 0; slot < U2_SLOT_COUNT; slot += 1) {
    const nameStart = profileNameOffset(slot);
    if (offset >= nameStart && offset < nameStart + U2_PROFILE_NAME_BYTES) {
      return true;
    }
    const triggerStart = triggerRangeOffset(slot);
    if (offset >= triggerStart && offset < triggerStart + U2_TRIGGER_RANGE_BYTES) {
      return true;
    }
  }
  return false;
}

/** Parses a 1592-byte config record into 3 editable slot views. */
export function parseUltimate2Config(record: Uint8Array): Ultimate2SlotConfig[] | null {
  if (!record || record.length !== U2_CONFIG_RECORD_LENGTH) {
    return null;
  }
  const slots: Ultimate2SlotConfig[] = [];
  for (let slot = 0; slot < U2_SLOT_COUNT; slot += 1) {
    const nameOffset = profileNameOffset(slot);
    const rangeOffset = triggerRangeOffset(slot);
    slots.push({
      index: slot,
      name: decodeUtf16BeName(record, nameOffset),
      nameOffset,
      triggerRangeOffset: rangeOffset,
      triggerRange: {
        leftStart: record[rangeOffset],
        leftEnd: record[rangeOffset + 1],
        rightStart: record[rangeOffset + 2],
        rightEnd: record[rangeOffset + 3],
      },
    });
  }
  return slots;
}

export interface Ultimate2SlotEdit {
  slotIndex: number;
  name?: string;
  triggerRange?: Ultimate2TriggerRange;
}

function isValidTriggerRange(range: Ultimate2TriggerRange): boolean {
  const values = [range.leftStart, range.leftEnd, range.rightStart, range.rightEnd];
  if (!values.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)) {
    return false;
  }
  return range.leftStart <= range.leftEnd && range.rightStart <= range.rightEnd;
}

/** Applies allowlisted edits to a copy of the record. Protected bytes stay unchanged. */
export function applyUltimate2Edits(
  record: Uint8Array,
  edits: readonly Ultimate2SlotEdit[],
): { ok: true; record: Uint8Array } | { ok: false; reason: string } {
  if (!record || record.length !== U2_CONFIG_RECORD_LENGTH) {
    return { ok: false, reason: 'Config record must be 1592 bytes.' };
  }
  const next = Uint8Array.from(record);
  for (const edit of edits) {
    if (!Number.isInteger(edit.slotIndex) || edit.slotIndex < 0 || edit.slotIndex >= U2_SLOT_COUNT) {
      return { ok: false, reason: `Slot ${edit.slotIndex} is out of range.` };
    }
    if (edit.name !== undefined) {
      const name = edit.name.trim();
      if (name.length === 0) {
        return { ok: false, reason: 'Profile name cannot be empty.' };
      }
      if (name.length > U2_PROFILE_NAME_CHARS) {
        return {
          ok: false,
          reason: `Profile name is longer than ${U2_PROFILE_NAME_CHARS} characters.`,
        };
      }
      encodeUtf16BeName(next, profileNameOffset(edit.slotIndex), name);
    }
    if (edit.triggerRange !== undefined) {
      if (!isValidTriggerRange(edit.triggerRange)) {
        return {
          ok: false,
          reason: 'Trigger ranges must use whole numbers from 0 to 255, with start at or below end.',
        };
      }
      const offset = triggerRangeOffset(edit.slotIndex);
      next[offset] = edit.triggerRange.leftStart;
      next[offset + 1] = edit.triggerRange.leftEnd;
      next[offset + 2] = edit.triggerRange.rightStart;
      next[offset + 3] = edit.triggerRange.rightEnd;
    }
  }
  return { ok: true, record: next };
}

export type Ultimate2MacroCompileResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: string };

/**
 * Compiles an app macro payload into an Ultimate 2 macro record for button
 * steps only. Stick and trigger steps are rejected until G1 proves the
 * hardware format. Never drops or approximates steps.
 */
export function compileUltimate2Macro(payload: CompiledMacroPayload): Ultimate2MacroCompileResult {
  const unsupported = payload.steps.find((step) => step.kind !== 'button');
  if (unsupported) {
    return {
      ok: false,
      reason: `Unsupported macro step kind "${unsupported.kind}". Only button steps are supported on this hardware format.`,
    };
  }
  if (payload.steps.length > U2_MACRO_MAX_STEPS) {
    return {
      ok: false,
      reason: `Macro has ${payload.steps.length} steps. The Ultimate 2 macro limit is ${U2_MACRO_MAX_STEPS} steps.`,
    };
  }
  if (payload.durationFrames > U2_MACRO_MAX_DURATION_FRAMES) {
    return {
      ok: false,
      reason: `Macro is ${payload.durationFrames} frames. The Ultimate 2 macro limit is ${U2_MACRO_MAX_DURATION_FRAMES} frames.`,
    };
  }
  const buttonIndex = new Map<string, number>([
    ['a', 0],
    ['b', 1],
    ['x', 2],
    ['y', 3],
    ['lb', 4],
    ['rb', 5],
    ['view', 6],
    ['start', 7],
    ['l3', 8],
    ['r3', 9],
    ['guide', 10],
    ['up', 11],
    ['down', 12],
    ['left', 13],
    ['right', 14],
  ]);
  const headerLength = 8;
  const stepLength = 6;
  const bytes = new Uint8Array(headerLength + payload.steps.length * stepLength);
  bytes.set([0x55, 0x32, 0x4d, 0x31], 0); // "U2M1"
  bytes[4] = 60;
  writeU16LE(bytes, 5, payload.durationFrames);
  bytes[7] = payload.steps.length;
  payload.steps.forEach((step, index) => {
    if (step.kind !== 'button') {
      return;
    }
    const offset = headerLength + index * stepLength;
    bytes[offset] = 0x01;
    bytes[offset + 1] = buttonIndex.get(step.button) ?? 0;
    writeU16LE(bytes, offset + 2, step.startFrame);
    writeU16LE(bytes, offset + 4, step.durationFrames);
  });
  return { ok: true, bytes };
}
