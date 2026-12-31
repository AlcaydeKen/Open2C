import { computeByteDiff, type ComputeDiffOptions } from './diff';
import { bytesEqual, sha256Hex } from './sha256';
import {
  WRITE_GATE_REQUIREMENT_LABELS,
  type OnboardTransport,
  type WriteGateRequirements,
  type WriteOutcome,
  type WritePhase,
} from './types';

export const MAX_WRITE_CHUNK_BYTES = 45;

export interface WriteGateResult {
  ok: boolean;
  reasons: string[];
}

/** Pure gate check. Every requirement must pass before a write starts. */
export function evaluateWriteGate(requirements: WriteGateRequirements): WriteGateResult {
  const reasons: string[] = [];
  for (const key of Object.keys(WRITE_GATE_REQUIREMENT_LABELS) as Array<
    keyof WriteGateRequirements
  >) {
    if (!requirements[key]) {
      reasons.push(WRITE_GATE_REQUIREMENT_LABELS[key]);
    }
  }
  return { ok: reasons.length === 0, reasons };
}

export interface ExecuteWriteOptions {
  transport: OnboardTransport;
  gate: WriteGateRequirements;
  /** Full current record read when the backup was verified. */
  baseline: Uint8Array;
  proposed: Uint8Array;
  allowlist: ComputeDiffOptions['allowlist'];
  fieldFor?: ComputeDiffOptions['fieldFor'];
  maxChunkBytes?: number;
  shouldCancel?: () => boolean;
  isDisconnected?: () => boolean;
  onPhase?: (phase: WritePhase) => void;
}

function fail(phase: WritePhase, reason: string): WriteOutcome {
  return { status: 'failed', phase, reason };
}

/**
 * Runs the guarded write flow: read, verify baseline, diff, write allowlisted
 * chunks, read back written regions, commit, verify full record. The commit is
 * never reported as cancelled. Cancellation is checked before commit only.
 */
export async function executeOnboardWrite(options: ExecuteWriteOptions): Promise<WriteOutcome> {
  const {
    transport,
    gate,
    baseline,
    proposed,
    allowlist,
    fieldFor,
    shouldCancel,
    isDisconnected,
    onPhase,
  } = options;
  const chunkBytes = Math.max(1, Math.min(MAX_WRITE_CHUNK_BYTES, options.maxChunkBytes ?? MAX_WRITE_CHUNK_BYTES));
  const setPhase = (phase: WritePhase) => onPhase?.(phase);

  const gateResult = evaluateWriteGate(gate);
  if (!gateResult.ok) {
    return fail('idle', gateResult.reasons.join(' '));
  }
  if (baseline.length !== proposed.length) {
    return fail('diff', 'Proposed record length does not match the current record.');
  }

  // Phase: read current record and confirm it matches the verified baseline.
  setPhase('read');
  let current: Uint8Array;
  try {
    current = await transport.readRecord();
  } catch (error) {
    return fail('read', errorMessage(error, 'Could not read the current record.'));
  }
  if (isDisconnected?.() || shouldCancel?.()) {
    return { status: 'cancelled', phase: 'read' };
  }
  if (!bytesEqual(current, baseline)) {
    return fail(
      'read',
      'Stale read: the controller record changed since the backup. Make a new backup first.',
    );
  }

  // Phase: diff. Protected bytes block the write.
  setPhase('diff');
  const diff = await computeByteDiff(current, proposed, {
    allowlist,
    fieldFor,
    maxRows: current.length,
  });
  if (diff.protectedOffsets.length > 0) {
    return fail(
      'diff',
      `The change touches ${diff.protectedOffsets.length} protected byte(s). Only allowlisted fields can be written.`,
    );
  }
  if (diff.changedBytes === 0) {
    return fail('diff', 'No changes to write.');
  }

  // Phase: write changed chunks. Pause input reports when required.
  setPhase('write');
  const writtenRanges: Array<{ start: number; end: number }> = [];
  let paused = false;
  const resume = async () => {
    if (paused && transport.resumeInput) {
      try {
        await transport.resumeInput();
      } catch {
        // Always try to resume, even after an error.
      }
    }
    paused = false;
  };

  try {
    if (transport.pauseInput) {
      await transport.pauseInput();
      paused = true;
    }
    for (const row of diff.rows) {
      const rowEnd = row.offset + row.length;
      let cursor = row.offset;
      while (cursor < rowEnd) {
        if (shouldCancel?.()) {
          await resume();
          return { status: 'cancelled', phase: 'write', changedBytes: diff.changedBytes };
        }
        if (isDisconnected?.()) {
          await resume();
          return fail('write', 'The controller disconnected before commit. No data was committed.');
        }
        const end = Math.min(rowEnd, cursor + chunkBytes);
        await transport.writeChunk(cursor, proposed.slice(cursor, end));
        cursor = end;
      }
      writtenRanges.push({ start: row.offset, end: rowEnd });
    }
  } catch (error) {
    await resume();
    return fail('write', errorMessage(error, 'The write failed before commit.'));
  }
  await resume();

  // Phase: read back each written region and compare bytes before commit.
  setPhase('read-back');
  let afterWrite: Uint8Array;
  try {
    afterWrite = await transport.readRecord();
  } catch (error) {
    return fail('read-back', errorMessage(error, 'Could not read back the written regions.'));
  }
  if (isDisconnected?.() || shouldCancel?.()) {
    return { status: 'cancelled', phase: 'read-back', changedBytes: diff.changedBytes };
  }
  for (const range of writtenRanges) {
    const expected = proposed.slice(range.start, range.end);
    const actual = afterWrite.slice(range.start, range.end);
    if (!bytesEqual(actual, expected)) {
      return fail(
        'read-back',
        `Read-back mismatch at offset ${range.start}. The write was not committed.`,
      );
    }
  }

  // Cancellation closes before commit.
  if (shouldCancel?.()) {
    return { status: 'cancelled', phase: 'read-back', changedBytes: diff.changedBytes };
  }
  if (isDisconnected?.()) {
    return fail('commit', 'The controller disconnected before commit. No data was committed.');
  }

  // Phase: commit. A started commit is never reported as cancelled.
  setPhase('commit');
  try {
    await transport.commit();
  } catch (error) {
    return fail('commit', errorMessage(error, 'The commit command failed.'));
  }

  // Phase: verify the full record against the proposed image.
  setPhase('verify');
  let verified: Uint8Array;
  try {
    verified = await transport.readRecord();
  } catch (error) {
    return fail('verify', errorMessage(error, 'Could not verify the committed record.'));
  }
  const verifiedSha = await sha256Hex(verified);
  if (!bytesEqual(verified, proposed) || verifiedSha !== diff.proposedSha256) {
    return {
      status: 'failed',
      phase: 'verify',
      reason: 'The committed record does not match the proposed image. Restore the backup.',
      changedBytes: diff.changedBytes,
      proposedSha256: diff.proposedSha256,
      currentSha256: verifiedSha,
    };
  }
  setPhase('verified');
  return {
    status: 'verified',
    phase: 'verified',
    changedBytes: diff.changedBytes,
    proposedSha256: diff.proposedSha256,
    currentSha256: verifiedSha,
  };
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return `${fallback} ${error.message}`;
  }
  return fallback;
}
