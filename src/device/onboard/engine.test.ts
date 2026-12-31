import { describe, expect, it } from 'vitest';
import { executeOnboardWrite, evaluateWriteGate } from './engine';
import type { OnboardTransport, WriteGateRequirements } from './types';
import { bytesEqual } from './sha256';

const GATE: WriteGateRequirements = {
  writeVerified: true,
  identityMatches: true,
  firmwareMatches: true,
  descriptorMatches: true,
  activeSession: true,
  backupDownloaded: true,
  backupReverified: true,
  backupMatchesBaseline: true,
  diffNonEmpty: true,
  confirmationComplete: true,
};

const ALLOWLIST = (offset: number) => offset >= 2 && offset < 6;

class MockTransport implements OnboardTransport {
  current: Uint8Array;
  commits = 0;
  writes: Array<{ offset: number; length: number }> = [];
  pauses = 0;
  resumes = 0;
  readCount = 0;
  corruptOnCommit = false;
  failOnCommit = false;
  onWrite?: () => void;
  onRead?: () => void;

  constructor(initial: Uint8Array) {
    this.current = Uint8Array.from(initial);
  }

  async readRecord(): Promise<Uint8Array> {
    this.readCount += 1;
    this.onRead?.();
    return Uint8Array.from(this.current);
  }

  async writeChunk(offset: number, data: Uint8Array): Promise<void> {
    this.current.set(data, offset);
    this.writes.push({ offset, length: data.length });
    this.onWrite?.();
  }

  async commit(): Promise<void> {
    this.commits += 1;
    if (this.failOnCommit) {
      throw new Error('commit failed');
    }
    if (this.corruptOnCommit) {
      this.current[3] = 0xff;
    }
  }

  async pauseInput(): Promise<void> {
    this.pauses += 1;
  }

  async resumeInput(): Promise<void> {
    this.resumes += 1;
  }
}

const BASELINE = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]);
const PROPOSED = Uint8Array.from([0, 1, 9, 3, 4, 8, 6, 7]);

describe('onboard write gate', () => {
  it('accepts all requirements and reports every missing requirement', () => {
    expect(evaluateWriteGate(GATE)).toEqual({ ok: true, reasons: [] });
    const missing = evaluateWriteGate({
      ...GATE,
      writeVerified: false,
      backupDownloaded: false,
      confirmationComplete: false,
    });
    expect(missing.ok).toBe(false);
    expect(missing.reasons).toHaveLength(3);
    expect(missing.reasons.join(' ')).toContain('hardware-verified');
    expect(missing.reasons.join(' ')).toContain('backup');
    expect(missing.reasons.join(' ')).toContain('confirmation');
  });

  it('blocks a write when any gate requirement fails and sends nothing', async () => {
    const transport = new MockTransport(BASELINE);
    const outcome = await executeOnboardWrite({
      transport,
      gate: { ...GATE, backupReverified: false },
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.reason).toContain('Re-select');
    expect(transport.writes).toHaveLength(0);
    expect(transport.commits).toBe(0);
  });
});

describe('onboard write execution', () => {
  it('writes only changed allowlisted chunks, reads back, commits, and verifies', async () => {
    const transport = new MockTransport(BASELINE);
    const phases: string[] = [];
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
      maxChunkBytes: 1,
      onPhase: (phase) => phases.push(phase),
    });
    expect(outcome.status).toBe('verified');
    expect(outcome.changedBytes).toBe(2);
    expect(transport.writes).toEqual([
      { offset: 2, length: 1 },
      { offset: 5, length: 1 },
    ]);
    expect(transport.commits).toBe(1);
    expect(transport.pauses).toBe(1);
    expect(transport.resumes).toBe(1);
    expect(bytesEqual(transport.current, PROPOSED)).toBe(true);
    expect(phases).toEqual(['read', 'diff', 'write', 'read-back', 'commit', 'verify', 'verified']);
    expect(outcome.currentSha256).toBe(outcome.proposedSha256);
  });

  it('blocks a stale read when the controller record changed since the backup', async () => {
    const changed = Uint8Array.from(BASELINE);
    changed[1] = 0xee;
    const transport = new MockTransport(changed);
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.phase).toBe('read');
    expect(outcome.reason).toContain('Stale read');
    expect(transport.commits).toBe(0);
  });

  it('blocks changes that touch protected bytes', async () => {
    const proposed = Uint8Array.from(BASELINE);
    proposed[1] = 0x99;
    const transport = new MockTransport(BASELINE);
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.phase).toBe('diff');
    expect(outcome.reason).toContain('protected');
    expect(transport.writes).toHaveLength(0);
    expect(transport.commits).toBe(0);
  });

  it('blocks an empty diff', async () => {
    const transport = new MockTransport(BASELINE);
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: BASELINE,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.reason).toContain('No changes');
  });

  it('stops before commit on a read-back mismatch', async () => {
    const transport = new MockTransport(BASELINE);
    transport.onWrite = () => {
      transport.current[2] = 0x55;
    };
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.phase).toBe('read-back');
    expect(outcome.reason).toContain('Read-back mismatch');
    expect(transport.commits).toBe(0);
    expect(transport.resumes).toBe(1);
  });

  it('cancels before commit when cancelled during the write', async () => {
    const transport = new MockTransport(BASELINE);
    let cancelled = false;
    transport.onWrite = () => {
      cancelled = true;
    };
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
      maxChunkBytes: 1,
      shouldCancel: () => cancelled,
    });
    expect(outcome.status).toBe('cancelled');
    expect(transport.commits).toBe(0);
    expect(transport.resumes).toBe(1);
  });

  it('cancels between read-back and commit without reporting a completed commit as cancelled', async () => {
    const transport = new MockTransport(BASELINE);
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
      shouldCancel: () => transport.readCount >= 2,
    });
    expect(outcome.status).toBe('cancelled');
    expect(outcome.phase).toBe('read-back');
    expect(transport.commits).toBe(0);
  });

  it('stops on disconnect before commit', async () => {
    const transport = new MockTransport(BASELINE);
    let disconnected = false;
    transport.onWrite = () => {
      disconnected = true;
    };
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
      maxChunkBytes: 1,
      isDisconnected: () => disconnected,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.reason).toContain('disconnected');
    expect(transport.commits).toBe(0);
  });

  it('reports a failed commit as failed, never cancelled', async () => {
    const transport = new MockTransport(BASELINE);
    transport.failOnCommit = true;
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.phase).toBe('commit');
    expect(outcome.reason).toContain('commit');
    expect(transport.commits).toBe(1);
  });

  it('fails verification when the committed record does not match the proposed image', async () => {
    const transport = new MockTransport(BASELINE);
    transport.corruptOnCommit = true;
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: BASELINE,
      proposed: PROPOSED,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.phase).toBe('verify');
    expect(outcome.reason).toContain('Restore the backup');
  });

  it('reuses the same engine to restore the saved backup', async () => {
    const written = new MockTransport(PROPOSED);
    const outcome = await executeOnboardWrite({
      transport: written,
      gate: GATE,
      baseline: PROPOSED,
      proposed: BASELINE,
      allowlist: ALLOWLIST,
    });
    expect(outcome.status).toBe('verified');
    expect(outcome.changedBytes).toBe(2);
    expect(bytesEqual(written.current, BASELINE)).toBe(true);
    expect(written.commits).toBe(1);
  });

  it('sends chunks no larger than 45 bytes', async () => {
    const initial = new Uint8Array(1592);
    const proposed = new Uint8Array(1592);
    proposed.fill(0x11, 10, 20);
    proposed.fill(0x22, 176, 180);
    const transport = new MockTransport(initial);
    const outcome = await executeOnboardWrite({
      transport,
      gate: GATE,
      baseline: initial,
      proposed,
      allowlist: () => true,
    });
    expect(outcome.status).toBe('verified');
    expect(transport.writes.every((write) => write.length <= 45)).toBe(true);
  });
});
