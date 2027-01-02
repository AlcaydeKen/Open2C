import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../onboard/sha256';
import {
  FLASH_BACKUP_NOTE,
  buildFlashBackupReceipt,
  flashBackupFilename,
  flashBackupReceiptFilename,
  parseFlashBackupReceipt,
  serializeFlashBackupReceipt,
  verifyFlashBackupFile,
} from './backupImage';

function makeImage(seed = 1): Uint8Array {
  const image = new Uint8Array(0x13000);
  for (let index = 0; index < image.length; index += 1) {
    image[index] = (index * 5 + seed) & 0xff;
  }
  return image;
}

const CONTROLLER = { vendorId: 0x2dc8, productId: 0x310a, productName: '8BitDo Ultimate 2C' };
const BOOTLOADER = {
  vendorId: 0x2dc8,
  productId: 0x3208,
  usagePage: 0x008c,
  identity: 0x301b,
  normalVendorId: 0x2dc8,
  normalProductId: 0x310a,
};

describe('Stage 1 flash backup receipt', () => {
  it('builds filenames and a strict receipt with all SHA-256 fields', async () => {
    const now = new Date('2027-01-02T00:00:00.000Z');
    const fileName = flashBackupFilename('8bitdo-u2c', now);
    const receiptName = flashBackupReceiptFilename('8bitdo-u2c', now);
    expect(fileName).toBe('u2c-stock-flash-8bitdo-u2c-2027-01-02T00-00-00-000Z.bin');
    expect(receiptName).toBe('u2c-stock-flash-8bitdo-u2c-2027-01-02T00-00-00-000Z.json');

    const image = makeImage();
    const { receipt } = await buildFlashBackupReceipt({
      manifestId: '8bitdo-u2c',
      image,
      fileName,
      controller: CONTROLLER,
      bootloader: BOOTLOADER,
      createdAt: now,
    });
    expect(receipt.format).toBe('open2c-flash-backup-receipt');
    expect(receipt.version).toBe(1);
    expect(receipt.createdAt).toBe('2027-01-02T00:00:00.000Z');
    expect(receipt.appVersion).toBe('2.3.0');
    expect(receipt.manifestId).toBe('8bitdo-u2c');
    expect(receipt.flash).toEqual({ start: 0x6000, length: 0x13000, sectorSize: 0x1000, sectorCount: 19 });
    expect(receipt.sha256).toBe(await sha256Hex(image));
    expect(receipt.payloadSha256).toBe(await sha256Hex(image.slice(0, 0x12400)));
    expect(receipt.tailSha256).toBe(await sha256Hex(image.slice(0x12400)));
    expect(receipt.note).toBe(FLASH_BACKUP_NOTE);
    expect(receipt.note).toContain('Application footprint only');
    expect(receipt.note).toContain('not included and were not written');

    const parsed = parseFlashBackupReceipt(serializeFlashBackupReceipt(receipt));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.receipt).toEqual(receipt);
    }
  });

  it('rejects malformed receipts and wrong image sizes', async () => {
    expect(parseFlashBackupReceipt('').ok).toBe(false);
    expect(parseFlashBackupReceipt('not json').ok).toBe(false);
    expect(parseFlashBackupReceipt(JSON.stringify({ format: 'wrong' })).ok).toBe(false);
    await expect(
      buildFlashBackupReceipt({
        manifestId: '8bitdo-u2c',
        image: new Uint8Array(10),
        fileName: 'x.bin',
        controller: CONTROLLER,
        bootloader: BOOTLOADER,
      }),
    ).rejects.toThrow();
  });

  it('re-verifies the re-selected backup against the session image and receipt', async () => {
    const now = new Date('2027-01-02T00:00:00.000Z');
    const image = makeImage();
    const fileName = flashBackupFilename('8bitdo-u2c', now);
    const { receipt } = await buildFlashBackupReceipt({
      manifestId: '8bitdo-u2c',
      image,
      fileName,
      controller: CONTROLLER,
      bootloader: BOOTLOADER,
      createdAt: now,
    });
    expect(
      await verifyFlashBackupFile({ bytes: image, expectedSha256: receipt.sha256, receipt }),
    ).toEqual({ ok: true, sha256: receipt.sha256 });

    const tampered = Uint8Array.from(image);
    tampered[0] ^= 0xff;
    const mismatch = await verifyFlashBackupFile({
      bytes: tampered,
      expectedSha256: receipt.sha256,
      receipt,
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.reason).toContain('SHA-256');
    }

    const truncated = await verifyFlashBackupFile({
      bytes: image.slice(0, 100),
      expectedSha256: receipt.sha256,
      receipt,
    });
    expect(truncated.ok).toBe(false);
  });
});
