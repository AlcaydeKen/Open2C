import { sha256Hex } from './sha256';

export const MAX_DIFF_ROWS = 200;

export interface ByteDiffRow {
  offset: number;
  length: number;
  field: string;
  currentHex: string;
  proposedHex: string;
}

export interface DiffRegion {
  field: string;
  changedBytes: number;
  minOffset: number;
  maxOffset: number;
}

export interface ByteDiff {
  changedBytes: number;
  rows: ByteDiffRow[];
  truncatedRows: boolean;
  regions: DiffRegion[];
  currentSha256: string;
  proposedSha256: string;
  protectedOffsets: number[];
}

export interface ComputeDiffOptions {
  allowlist: (offset: number) => boolean;
  fieldFor?: (offset: number) => string;
  maxRows?: number;
}

function hexSlice(bytes: Uint8Array, start: number, end: number): string {
  const parts: string[] = [];
  for (let index = start; index < end; index += 1) {
    parts.push(bytes[index].toString(16).padStart(2, '0'));
  }
  return parts.join(' ');
}

/** Computes a byte-level diff and rejects any changed byte outside the allowlist. */
export async function computeByteDiff(
  current: Uint8Array,
  proposed: Uint8Array,
  options: ComputeDiffOptions,
): Promise<ByteDiff> {
  if (current.length !== proposed.length) {
    throw new Error('Current and proposed records have different lengths.');
  }
  const maxRows = options.maxRows ?? MAX_DIFF_ROWS;
  const fieldFor = options.fieldFor ?? (() => 'record');
  const rows: ByteDiffRow[] = [];
  const regions = new Map<string, DiffRegion>();
  const protectedOffsets: number[] = [];
  let changedBytes = 0;
  let truncatedRows = false;

  let index = 0;
  while (index < current.length) {
    if (current[index] === proposed[index]) {
      index += 1;
      continue;
    }
    const start = index;
    const field = fieldFor(index);
    const allow = options.allowlist(index);
    index += 1;
    // Group contiguous changed bytes in the same field.
    while (
      index < current.length &&
      current[index] !== proposed[index] &&
      fieldFor(index) === field
    ) {
      index += 1;
    }
    const length = index - start;
    changedBytes += length;
    for (let offset = start; offset < index; offset += 1) {
      if (!options.allowlist(offset)) {
        protectedOffsets.push(offset);
      }
    }
    if (rows.length < maxRows) {
      rows.push({
        offset: start,
        length,
        field,
        currentHex: hexSlice(current, start, index),
        proposedHex: hexSlice(proposed, start, index),
      });
    } else {
      truncatedRows = true;
    }
    const region = regions.get(field) ?? {
      field,
      changedBytes: 0,
      minOffset: start,
      maxOffset: index - 1,
    };
    region.changedBytes += length;
    region.maxOffset = index - 1;
    regions.set(field, region);
    if (!allow) {
      // Keep scanning to list every protected offset.
      continue;
    }
  }

  return {
    changedBytes,
    rows,
    truncatedRows,
    regions: [...regions.values()],
    currentSha256: await sha256Hex(current),
    proposedSha256: await sha256Hex(proposed),
    protectedOffsets,
  };
}
