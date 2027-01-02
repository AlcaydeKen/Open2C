import { describe, expect, it } from 'vitest';
import { FIRMWARE_ALLOWLIST } from './allowlist';
import {
  APP_PAYLOAD_SIZE,
  DAT_HEADER_LENGTH,
  FULL_FLASH_IMAGE_SIZE,
  TAIL_LENGTH,
  assembleFlashImage,
  computeFlashDiff,
  headerChecksMatch,
  parseFirmwareImage,
} from './image';

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function makePayload(seed = 1): Uint8Array {
  const payload = new Uint8Array(APP_PAYLOAD_SIZE);
  for (let index = 0; index < payload.length; index += 1) {
    payload[index] = (index * 7 + seed) & 0xff;
  }
  payload[8] = 0x4b;
  payload[9] = 0x4e;
  payload[10] = 0x4c;
  payload[11] = 0x54;
  writeU32(payload, 24, 0x12274);
  return payload;
}

function makeFullBin(seed = 1): Uint8Array {
  const payload = makePayload(seed);
  const tail = new Uint8Array(TAIL_LENGTH);
  for (let index = 0; index < tail.length; index += 1) {
    tail[index] = (index * 3 + 0x22) & 0xff;
  }
  const full = new Uint8Array(FULL_FLASH_IMAGE_SIZE);
  full.set(payload, 0);
  full.set(tail, APP_PAYLOAD_SIZE);
  return full;
}

function makeDat(options: {
  version?: number;
  flashAddress?: number;
  payloadLength?: number;
  productId?: number;
  payload?: Uint8Array;
} = {}): Uint8Array {
  const bytes = new Uint8Array(DAT_HEADER_LENGTH + APP_PAYLOAD_SIZE);
  writeU32(bytes, 0x00, options.version ?? 109);
  writeU32(bytes, 0x04, options.flashAddress ?? 0x6000);
  writeU32(bytes, 0x08, options.payloadLength ?? 0x12400);
  writeU32(bytes, 0x0c, options.productId ?? 0x301b);
  bytes.set([0x4b, 0x4e, 0x32, 0x34], 0x10);
  writeU32(bytes, 0x14, 0);
  writeU32(bytes, 0x18, 0);
  bytes.set(options.payload ?? makePayload(), DAT_HEADER_LENGTH);
  return bytes;
}

describe('firmware image parser', () => {
  it('accepts a full 0x13000 .bin with payload and tail', () => {
    const full = makeFullBin();
    const result = parseFirmwareImage(full);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.image.container).toBe('bin-full');
    expect(result.image.fileSize).toBe(0x13000);
    expect(result.image.payload).toHaveLength(0x12400);
    expect(result.image.tail).toHaveLength(0xc00);
    expect(result.image.datHeader).toBeNull();
    expect(result.image.imageSize).toBe(0x12274);
  });

  it('accepts an app-only 0x12400 .bin', () => {
    const result = parseFirmwareImage(makePayload());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.image.container).toBe('bin-app');
    expect(result.image.tail).toBeNull();
  });

  it('accepts a vendor 0x1241C .dat with a valid 28-byte header', () => {
    const result = parseFirmwareImage(makeDat());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.image.container).toBe('dat');
    expect(result.image.datHeader).toEqual({
      version: 109,
      flashAddress: 0x6000,
      payloadLength: 0x12400,
      productId: 0x301b,
      chipText: 'KN24',
      revision: 0,
      reserved: 0,
    });
  });

  it('rejects unknown sizes, bad headers, missing KNLT, wrong product, and dongle images', () => {
    expect(parseFirmwareImage(new Uint8Array(100)).ok).toBe(false);
    expect(parseFirmwareImage(new Uint8Array(0)).ok).toBe(false);
    expect(parseFirmwareImage(makeDat({ flashAddress: 0x0 })).ok).toBe(false);
    expect(parseFirmwareImage(makeDat({ payloadLength: 0x1000 })).ok).toBe(false);
    expect(parseFirmwareImage(makeDat({ productId: 0x1234 })).ok).toBe(false);
    const dongle = parseFirmwareImage(makeDat({ productId: 0x301c }));
    expect(dongle.ok).toBe(false);
    if (!dongle.ok) {
      expect(dongle.reason).toContain('0x301C');
    }

    const payload = makePayload();
    payload[8] = 0x00;
    expect(parseFirmwareImage(payload).ok).toBe(false);
    const full = makeFullBin();
    full[8] = 0x00;
    expect(parseFirmwareImage(full).ok).toBe(false);
  });

  it('assembles full images directly and app-only images with the Stage 1 tail', () => {
    const full = makeFullBin();
    const parsedFull = parseFirmwareImage(full);
    expect(parsedFull.ok).toBe(true);
    if (!parsedFull.ok) return;
    const fullAssembled = assembleFlashImage(parsedFull.image, null);
    expect(fullAssembled.ok).toBe(true);
    if (fullAssembled.ok) {
      expect(Array.from(fullAssembled.image)).toEqual(Array.from(full));
    }

    const parsedApp = parseFirmwareImage(makePayload(2));
    expect(parsedApp.ok).toBe(true);
    if (!parsedApp.ok) return;
    expect(assembleFlashImage(parsedApp.image, null).ok).toBe(false);

    const tail = full.slice(APP_PAYLOAD_SIZE, APP_PAYLOAD_SIZE + TAIL_LENGTH);
    const assembled = assembleFlashImage(parsedApp.image, tail);
    expect(assembled.ok).toBe(true);
    if (assembled.ok) {
      expect(assembled.image).toHaveLength(0x13000);
      expect(Array.from(assembled.image.slice(APP_PAYLOAD_SIZE))).toEqual(Array.from(tail));
    }
  });

  it('applies allowlist header checks including version and image size', () => {
    const entry = FIRMWARE_ALLOWLIST[0]!;
    const parsed = parseFirmwareImage(makeDat());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(headerChecksMatch(entry, parsed.image)).toEqual({ ok: true });

    const wrongVersion = parseFirmwareImage(makeDat({ version: 110 }));
    expect(wrongVersion.ok).toBe(true);
    if (wrongVersion.ok) {
      expect(headerChecksMatch(entry, wrongVersion.image).ok).toBe(false);
    }

    const payload = makePayload();
    writeU32(payload, 24, 0x12345);
    const wrongImageSize = parseFirmwareImage(payload);
    expect(wrongImageSize.ok).toBe(true);
    if (wrongImageSize.ok) {
      expect(headerChecksMatch(entry, wrongImageSize.image).ok).toBe(false);
    }
    const fullParsed = parseFirmwareImage(makeFullBin());
    if (fullParsed.ok) {
      expect(headerChecksMatch(entry, fullParsed.image).ok).toBe(false);
    }
  });

  it('computes aligned sector diff and bounded previews', () => {
    const current = makeFullBin();
    const target = Uint8Array.from(current);
    target[0x1000] = target[0x1000] ^ 0xff;
    target[0x1001] = target[0x1001] ^ 0x0f;
    target[0x12000] = target[0x12000] ^ 0x01;
    const diff = computeFlashDiff(current, target);
    expect(diff.totalChangedBytes).toBe(3);
    expect(diff.changedSectors.map((row) => row.address)).toEqual([0x7000, 0x18000]);
    expect(diff.changedSectors[0]!.changedBytes).toBe(2);
    expect(diff.changedSectors[0]!.state).toBe('erase + program');
    expect(diff.changedSectors[0]!.preview).toHaveLength(2);
    expect(diff.changedSectors[0]!.preview[0]!.offset).toBe(0x7000);
    expect(diff.firstChangedOffset).toBe(0x7000);
    expect(diff.lastChangedOffset).toBe(0x18000);
    expect(diff.sectors).toHaveLength(19);
    expect(diff.sectors.filter((row) => row.state === 'unchanged')).toHaveLength(17);
    expect(() => computeFlashDiff(current.slice(0, 10), target)).toThrow();
  });
});
