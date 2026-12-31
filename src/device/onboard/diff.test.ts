import { describe, expect, it } from 'vitest';
import { computeByteDiff } from './diff';
import { sha256Hex } from './sha256';

const allowlist = (offset: number) => offset === 1 || offset === 2 || offset === 5;

describe('onboard byte diff', () => {
  it('groups contiguous changed bytes and computes both SHA-256 digests', async () => {
    const current = Uint8Array.from([0, 10, 20, 30, 40, 50]);
    const proposed = Uint8Array.from([0, 11, 21, 30, 40, 51]);
    const diff = await computeByteDiff(current, proposed, {
      allowlist,
      fieldFor: (offset) => (offset < 3 ? 'slot name' : 'trigger range'),
    });
    expect(diff.changedBytes).toBe(3);
    expect(diff.protectedOffsets).toEqual([]);
    expect(diff.rows).toEqual([
      { offset: 1, length: 2, field: 'slot name', currentHex: '0a 14', proposedHex: '0b 15' },
      { offset: 5, length: 1, field: 'trigger range', currentHex: '32', proposedHex: '33' },
    ]);
    expect(diff.regions).toEqual([
      { field: 'slot name', changedBytes: 2, minOffset: 1, maxOffset: 2 },
      { field: 'trigger range', changedBytes: 1, minOffset: 5, maxOffset: 5 },
    ]);
    expect(diff.currentSha256).toBe(await sha256Hex(current));
    expect(diff.proposedSha256).toBe(await sha256Hex(proposed));
  });

  it('reports protected offsets when a change touches protected bytes', async () => {
    const current = Uint8Array.from([0, 10, 20, 30, 40, 50]);
    const proposed = Uint8Array.from([0, 11, 20, 31, 40, 50]);
    const diff = await computeByteDiff(current, proposed, { allowlist });
    expect(diff.changedBytes).toBe(2);
    expect(diff.protectedOffsets).toEqual([3]);
  });

  it('caps display rows but counts every changed byte', async () => {
    const current = new Uint8Array(10);
    const proposed = Uint8Array.from([1, 0, 1, 0, 1, 0, 1, 0, 1, 0]);
    const diff = await computeByteDiff(current, proposed, {
      allowlist: () => true,
      maxRows: 2,
    });
    expect(diff.changedBytes).toBe(5);
    expect(diff.rows).toHaveLength(2);
    expect(diff.truncatedRows).toBe(true);
  });

  it('returns zero changes for identical records and throws on length mismatch', async () => {
    const same = await computeByteDiff(new Uint8Array(4), new Uint8Array(4), {
      allowlist: () => true,
    });
    expect(same.changedBytes).toBe(0);
    expect(same.rows).toEqual([]);
    await expect(
      computeByteDiff(new Uint8Array(4), new Uint8Array(5), { allowlist: () => true }),
    ).rejects.toThrow('different lengths');
  });
});
