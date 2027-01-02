/**
 * Four-stage guarded flasher pipeline: read stock flash, erase/program only
 * differing sectors, read back byte-for-byte, and reset to normal mode.
 * Pure orchestration over BootloaderTransport. No React or DOM APIs.
 */

import { bytesEqual, sha256Hex } from '../onboard/sha256';
import {
  APPLICATION_END,
  APPLICATION_SIZE,
  APPLICATION_START,
  MAX_CHUNK_BYTES,
  SECTOR_SIZE,
  hexAddress,
  validateProgram,
} from './firewall';
import {
  CONTROLLER_BOOTLOADER_IDENTITY,
  DONGLE_BOOTLOADER_IDENTITY,
} from './protocol';
import { computeFlashDiff, FULL_FLASH_IMAGE_SIZE } from './image';
import type { BootloaderTransport } from './transport';

export interface FlashProgress {
  stage: 'read' | 'preflight' | 'erase' | 'blank-check' | 'program' | 'sector-readback' | 'verify';
  bytesRead?: number;
  bytesWritten?: number;
  totalBytes: number;
  percent: number;
  address?: number;
  sectorAddress?: number;
  sectorIndex?: number;
  chunkBytes?: number;
}

export interface StockReadbackResult {
  image: Uint8Array;
  sha256: string;
  payloadSha256: string;
  tailSha256: string;
  identity: number;
}

export type PipelineFailurePhase =
  | 'identity'
  | 'read'
  | 'preflight'
  | 'diff'
  | 'erase'
  | 'blank-check'
  | 'program'
  | 'sector-readback'
  | 'verify'
  | 'reset';

export type StockReadbackOutcome =
  | { status: 'verified'; result: StockReadbackResult }
  | { status: 'failed'; phase: PipelineFailurePhase; reason: string };

async function assertControllerIdentity(transport: BootloaderTransport): Promise<number> {
  const identity = await transport.identify();
  if (identity === CONTROLLER_BOOTLOADER_IDENTITY) {
    return identity;
  }
  if (identity === DONGLE_BOOTLOADER_IDENTITY) {
    throw new Error(
      'Bootloader identity 0x301C is the 2.4 GHz dongle. Open2C v2.3.0 flashes only the controller (0x301B).',
    );
  }
  throw new Error(
    `Bootloader identity ${identity < 0 ? 'missing' : `0x${identity.toString(16).toUpperCase()}`} is not the Ultimate 2C controller (0x301B).`,
  );
}

/** Reads the full application footprint [0x6000, 0x19000) in 46-byte chunks. */
export async function readApplicationFlash(
  transport: BootloaderTransport,
  options: {
    onProgress?: (progress: FlashProgress) => void;
    shouldCancel?: () => boolean;
    stage?: FlashProgress['stage'];
  } = {},
): Promise<Uint8Array> {
  const image = new Uint8Array(APPLICATION_SIZE);
  const stage = options.stage ?? 'read';
  let offset = 0;
  while (offset < APPLICATION_SIZE) {
    if (options.shouldCancel?.()) {
      throw new Error('Read cancelled before completion.');
    }
    const length = Math.min(MAX_CHUNK_BYTES, APPLICATION_SIZE - offset);
    const address = APPLICATION_START + offset;
    const chunk = await transport.readFlash(address, length);
    if (chunk.length !== length) {
      throw new Error(`Bootloader read returned ${chunk.length} bytes instead of ${length}.`);
    }
    image.set(chunk, offset);
    offset += length;
    options.onProgress?.({
      stage,
      bytesRead: offset,
      totalBytes: APPLICATION_SIZE,
      percent: Math.floor((offset / APPLICATION_SIZE) * 100),
      address,
    });
  }
  return image;
}

async function computeStockReadback(image: Uint8Array, identity: number): Promise<StockReadbackResult> {
  const sha256 = await sha256Hex(image);
  const payloadSha256 = await sha256Hex(image.slice(0, 0x12400));
  const tailSha256 = await sha256Hex(image.slice(0x12400));
  return { image, sha256, payloadSha256, tailSha256, identity };
}

/** Stage 1 read-only path: identity check, full readback, hashes. */
export async function readStockFlash(opts: {
  transport: BootloaderTransport;
  onProgress?: (progress: FlashProgress) => void;
  shouldCancel?: () => boolean;
}): Promise<StockReadbackOutcome> {
  let identity: number;
  try {
    identity = await assertControllerIdentity(opts.transport);
  } catch (error) {
    return {
      status: 'failed',
      phase: 'identity',
      reason: error instanceof Error ? error.message : 'Bootloader identity failed.',
    };
  }
  let image: Uint8Array;
  try {
    image = await readApplicationFlash(opts.transport, {
      onProgress: opts.onProgress,
      shouldCancel: opts.shouldCancel,
    });
  } catch (error) {
    return {
      status: 'failed',
      phase: 'read',
      reason: error instanceof Error ? error.message : 'Stock flash read failed.',
    };
  }
  return { status: 'verified', result: await computeStockReadback(image, identity) };
}

export interface ExecuteGuardedWriteOptions {
  transport: BootloaderTransport;
  target: Uint8Array;
  targetSha256: string;
  /** When set, pre-flight requires the current flash SHA-256 to equal this. */
  expectedCurrentSha256?: string;
  onProgress?: (progress: FlashProgress) => void;
  shouldCancel?: () => boolean;
}

export type GuardedWriteOutcome =
  | {
      status: 'verified';
      readbackSha256: string;
      targetSha256: string;
      changedSectors: number[];
      changedBytes: number;
    }
  | {
      status: 'failed';
      phase: PipelineFailurePhase;
      reason: string;
      sectorAddress?: number;
      offset?: number;
    };

function fail(
  phase: PipelineFailurePhase,
  reason: string,
  extra: { sectorAddress?: number; offset?: number } = {},
): GuardedWriteOutcome {
  return { status: 'failed', phase, reason, ...extra };
}

/**
 * Stage 3 write path. Checks identity, pre-flight baseline, diffs sectors,
 * erases only differing sectors (blank-checked), programs without crossing
 * 256-byte pages, reads each sector back, then verifies the full footprint
 * byte-for-byte and by SHA-256. Never retries erase, program, or reset.
 */
export async function executeGuardedWrite(
  options: ExecuteGuardedWriteOptions,
): Promise<GuardedWriteOutcome> {
  const { transport, target, targetSha256, onProgress, shouldCancel } = options;
  if (target.length !== FULL_FLASH_IMAGE_SIZE) {
    return fail('diff', 'Target flash image must be exactly 0x13000 bytes.');
  }

  try {
    await assertControllerIdentity(transport);
  } catch (error) {
    return fail('identity', error instanceof Error ? error.message : 'Bootloader identity failed.');
  }

  let current: Uint8Array;
  try {
    current = await readApplicationFlash(transport, {
      onProgress,
      shouldCancel,
      stage: 'preflight',
    });
  } catch (error) {
    return fail('preflight', error instanceof Error ? error.message : 'Pre-flight read failed.');
  }

  const currentSha = await sha256Hex(current);
  if (options.expectedCurrentSha256 && currentSha !== options.expectedCurrentSha256) {
    return fail(
      'preflight',
      'The current flash no longer matches the Stage 1 baseline. Create a new Stage 1 backup before writing.',
    );
  }

  const diff = computeFlashDiff(current, target);
  if (diff.changedSectors.length === 0) {
    return fail('diff', 'No changes to write. The flash already matches the target image.');
  }

  for (const row of diff.changedSectors) {
    const sectorStart = row.index * SECTOR_SIZE;
    const sectorTarget = target.slice(sectorStart, sectorStart + SECTOR_SIZE);

    onProgress?.({
      stage: 'erase',
      totalBytes: APPLICATION_SIZE,
      percent: Math.floor((row.index / diff.sectors.length) * 100),
      address: row.address,
      sectorAddress: row.address,
      sectorIndex: row.index,
    });
    try {
      await transport.eraseSector(row.address);
    } catch (error) {
      return fail(
        'erase',
        error instanceof Error ? error.message : 'Sector erase failed.',
        { sectorAddress: row.address },
      );
    }

    // Erase ACK is not proof of blank flash: read the sector back.
    onProgress?.({
      stage: 'blank-check',
      totalBytes: APPLICATION_SIZE,
      percent: Math.floor((row.index / diff.sectors.length) * 100),
      address: row.address,
      sectorAddress: row.address,
      sectorIndex: row.index,
    });
    let blankSector: Uint8Array;
    try {
      blankSector = await readApplicationFlashRange(transport, row.address, SECTOR_SIZE);
    } catch (error) {
      return fail(
        'blank-check',
        error instanceof Error ? error.message : 'Erase blank check read failed.',
        { sectorAddress: row.address },
      );
    }
    for (let offset = 0; offset < SECTOR_SIZE; offset += 1) {
      if (blankSector[offset] !== 0xff) {
        return fail(
          'blank-check',
          `Sector ${hexAddress(row.address)} is not blank after erase at offset ${hexAddress(row.address + offset)}.`,
          { sectorAddress: row.address, offset: row.address + offset },
        );
      }
    }

    // Program in chunks of at most 46 bytes and never crossing a 256-byte page.
    let cursor = 0;
    while (cursor < SECTOR_SIZE) {
      const address = row.address + cursor;
      const pageRemaining = 0x100 - (address & 0xff);
      const length = Math.min(MAX_CHUNK_BYTES, pageRemaining, SECTOR_SIZE - cursor);
      const chunk = sectorTarget.slice(cursor, cursor + length);
      validateProgram(address, length);
      try {
        await transport.program(address, chunk);
      } catch (error) {
        return fail(
          'program',
          error instanceof Error ? error.message : 'Flash program failed.',
          { sectorAddress: row.address, offset: address },
        );
      }
      cursor += length;
      onProgress?.({
        stage: 'program',
        bytesWritten: row.index * SECTOR_SIZE + cursor,
        totalBytes: APPLICATION_SIZE,
        percent: Math.floor(
          ((row.index * SECTOR_SIZE + cursor) / diff.changedSectors.length / SECTOR_SIZE) * 100,
        ),
        address,
        sectorAddress: row.address,
        sectorIndex: row.index,
        chunkBytes: length,
      });
    }

    // Per-sector byte-for-byte readback.
    onProgress?.({
      stage: 'sector-readback',
      totalBytes: APPLICATION_SIZE,
      percent: Math.floor((row.index / diff.sectors.length) * 100),
      address: row.address,
      sectorAddress: row.address,
      sectorIndex: row.index,
    });
    let readbackSector: Uint8Array;
    try {
      readbackSector = await readApplicationFlashRange(transport, row.address, SECTOR_SIZE);
    } catch (error) {
      return fail(
        'sector-readback',
        error instanceof Error ? error.message : 'Sector readback failed.',
        { sectorAddress: row.address },
      );
    }
    for (let offset = 0; offset < SECTOR_SIZE; offset += 1) {
      if (readbackSector[offset] !== sectorTarget[offset]) {
        return fail(
          'sector-readback',
          `Sector readback mismatch at ${hexAddress(row.address + offset)}.`,
          { sectorAddress: row.address, offset: row.address + offset },
        );
      }
    }
  }

  // Full-footprint readback and SHA-256 verification.
  onProgress?.({
    stage: 'verify',
    totalBytes: APPLICATION_SIZE,
    percent: 0,
    address: APPLICATION_START,
  });
  let readback: Uint8Array;
  try {
    readback = await readApplicationFlash(transport, {
      onProgress,
      shouldCancel,
      stage: 'verify',
    });
  } catch (error) {
    return fail('verify', error instanceof Error ? error.message : 'Full readback failed.');
  }
  const readbackSha256 = await sha256Hex(readback);
  if (!bytesEqual(readback, target) || readbackSha256 !== targetSha256) {
    return fail(
      'verify',
      'Full readback does not match the target image SHA-256. The controller stays in bootloader mode.',
    );
  }
  return {
    status: 'verified',
    readbackSha256,
    targetSha256,
    changedSectors: diff.changedSectors.map((row) => row.address),
    changedBytes: diff.totalChangedBytes,
  };
}

async function readApplicationFlashRange(
  transport: BootloaderTransport,
  start: number,
  length: number,
): Promise<Uint8Array> {
  const out = new Uint8Array(length);
  let offset = 0;
  while (offset < length) {
    const chunkLength = Math.min(MAX_CHUNK_BYTES, length - offset);
    const address = start + offset;
    if (address < APPLICATION_START || address + chunkLength > APPLICATION_END) {
      throw new Error('Read range is outside the application footprint.');
    }
    const chunk = await transport.readFlash(address, chunkLength);
    if (chunk.length !== chunkLength) {
      throw new Error('Bootloader read returned an unexpected byte count.');
    }
    out.set(chunk, offset);
    offset += chunkLength;
  }
  return out;
}

export interface ResetAndVerifyOptions {
  transport: BootloaderTransport;
  timeoutMs?: number;
  isNormalModePresent: () => Promise<boolean>;
  subscribe?: (listener: () => void) => () => void;
  pollIntervalMs?: number;
}

export type ResetAndVerifyOutcome =
  | { status: 'verified'; reenumerated: true }
  | { status: 'failed'; phase: PipelineFailurePhase; reason: string };

/**
 * Stage 4: send reset (once, no retry), close the bootloader session, then
 * require normal-mode 2DC8:310A re-enumeration within the timeout.
 */
export async function resetAndVerifyNormalMode(
  options: ResetAndVerifyOptions,
): Promise<ResetAndVerifyOutcome> {
  try {
    await options.transport.reset();
  } catch (error) {
    return {
      status: 'failed',
      phase: 'reset',
      reason: error instanceof Error ? error.message : 'Bootloader reset command failed.',
    };
  }
  try {
    await options.transport.close();
  } catch {
    // Closing a disconnected bootloader session is allowed.
  }

  const timeoutMs = options.timeoutMs ?? 15000;
  const pollIntervalMs = options.pollIntervalMs ?? 250;
  const found = await waitForNormalMode({
    timeoutMs,
    pollIntervalMs,
    isNormalModePresent: options.isNormalModePresent,
    subscribe: options.subscribe,
  });
  if (found) {
    return { status: 'verified', reenumerated: true };
  }
  return {
    status: 'failed',
    phase: 'reset',
    reason:
      'Normal mode 2DC8:310A did not re-enumerate within 15 seconds. The controller may still be in bootloader mode. Check again or restore the Stage 1 backup.',
  };
}

export async function waitForNormalMode(options: {
  timeoutMs: number;
  pollIntervalMs?: number;
  isNormalModePresent: () => Promise<boolean>;
  subscribe?: (listener: () => void) => () => void;
}): Promise<boolean> {
  const pollIntervalMs = options.pollIntervalMs ?? 250;
  if (await safeIsPresent(options.isNormalModePresent)) {
    return true;
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined = undefined;
    let interval: ReturnType<typeof setInterval> | undefined = undefined;
    let unsubscribe: (() => void) | undefined = undefined;
    const finish = (value: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      if (interval) {
        clearInterval(interval);
      }
      unsubscribe?.();
      resolve(value);
    };
    const check = async () => {
      if (settled) {
        return;
      }
      if (await safeIsPresent(options.isNormalModePresent)) {
        finish(true);
      }
    };
    timer = setTimeout(() => finish(false), options.timeoutMs);
    interval = setInterval(() => void check(), pollIntervalMs);
    unsubscribe = options.subscribe?.(() => void check());
  });
}

async function safeIsPresent(check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check();
  } catch {
    return false;
  }
}
