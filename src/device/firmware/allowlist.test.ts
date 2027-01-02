import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FIRMWARE_ALLOWLIST,
  evaluateFirmwareTrust,
  findAllowlistEntry,
  isValidSha256Pin,
} from './allowlist';

const STOCK_SHA = '87349e603bb92d6ae9ff6defb6f32b10de2f2d3252fe4e442fa7993f982f2a5a';

describe('verified firmware allowlist', () => {
  it('ships the stock v1.09 .dat metadata seed', () => {
    expect(FIRMWARE_ALLOWLIST).toHaveLength(1);
    const entry = FIRMWARE_ALLOWLIST[0]!;
    expect(entry.id).toBe('u2c-stock-1.09-dat');
    expect(entry.kind).toBe('stock');
    expect(entry.container).toBe('dat');
    expect(entry.fileSize).toBe(74780);
    expect(entry.sha256).toBe(STOCK_SHA);
    expect(entry.target).toEqual({
      normalVendorId: 0x2dc8,
      normalProductId: 0x310a,
      bootloaderVendorId: 0x2dc8,
      bootloaderProductId: 0x3208,
      bootloaderUsagePage: 0x008c,
      bootloaderIdentity: 0x301b,
    });
    expect(entry.headerChecks).toEqual({
      version: 109,
      flashAddress: 0x6000,
      payloadLength: 0x12400,
      productId: 0x301b,
      telinkMagic: 'KNLT',
      imageSize: 0x12274,
    });
  });

  it('matches an allowlist entry only by exact size and digest', () => {
    expect(findAllowlistEntry(74780, STOCK_SHA)?.id).toBe('u2c-stock-1.09-dat');
    expect(findAllowlistEntry(74780, 'a'.repeat(64))).toBeNull();
    expect(findAllowlistEntry(74781, STOCK_SHA)).toBeNull();
  });

  it('accepts a matching user SHA-256 pin and rejects mismatches or bad formats', () => {
    const digest = 'b'.repeat(64);
    expect(evaluateFirmwareTrust({ fileSize: 77824, sha256: digest })).toMatchObject({
      status: 'blocked',
    });
    expect(evaluateFirmwareTrust({ fileSize: 77824, sha256: digest, userPin: digest })).toEqual({
      status: 'user-pin',
    });
    expect(
      evaluateFirmwareTrust({
        fileSize: 77824,
        sha256: digest,
        userPin: 'c'.repeat(64),
      }),
    ).toMatchObject({ status: 'blocked' });
    expect(
      evaluateFirmwareTrust({ fileSize: 77824, sha256: digest, userPin: 'B'.repeat(64) }),
    ).toMatchObject({ status: 'blocked' });
    expect(isValidSha256Pin(digest)).toBe(true);
    expect(isValidSha256Pin('short')).toBe(false);
  });

  it('prefers the allowlist match when the file matches a seed entry', () => {
    expect(
      evaluateFirmwareTrust({ fileSize: 74780, sha256: STOCK_SHA, userPin: 'c'.repeat(64) }),
    ).toMatchObject({ status: 'allowlist' });
  });

  it('stores metadata only and no binary payloads', () => {
    for (const entry of FIRMWARE_ALLOWLIST) {
      expect(Object.keys(entry)).not.toContain('data');
      expect(Object.keys(entry)).not.toContain('bytes');
      expect(Object.keys(entry)).not.toContain('url');
      expect(JSON.stringify(entry).length).toBeLessThan(2048);
    }
    const source = readFileSync('src/device/firmware/allowlist.ts', 'utf8');
    expect(source).not.toMatch(/[A-Za-z0-9+/]{200,}/);
    expect(source).not.toMatch(/https?:\/\//);
  });
});
