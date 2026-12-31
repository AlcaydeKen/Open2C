import { describe, expect, it } from 'vitest';
import { BackupSchema, MAX_BACKUP_DECODED_BYTES } from '../../domain/onboard';
import {
  backupFilename,
  compareBackupToCurrent,
  createOnboardBackup,
  parseOnboardBackupText,
  serializeOnboardBackup,
} from './backup';
import { bytesToBase64, sha256Hex } from './sha256';

const CONTROLLER = {
  vendorId: 0x2dc8,
  productId: 0x310b,
  productName: '8BitDo Ultimate 2 Wireless',
  firmwareLabel: 'protocol-reference',
  transport: 'usb' as const,
};

async function makeBackup(config = Uint8Array.from([1, 2, 3, 4]), descriptorSha = 'a'.repeat(64)) {
  return createOnboardBackup({
    driverId: '8bitdo-u2-wireless',
    controller: CONTROLLER,
    descriptorSha256: descriptorSha,
    sections: [
      { id: 'config', offset: 0, data: config },
      { id: 'macro-0', offset: 4096, data: Uint8Array.from([9, 9]) },
    ],
    now: new Date('2026-01-01T00:00:00.000Z'),
  });
}

describe('onboard backup format', () => {
  it('creates a strict full-coverage backup and round-trips through JSON', async () => {
    const backup = await makeBackup();
    expect(backup.format).toBe('open2c-backup');
    expect(backup.version).toBe(1);
    expect(backup.coverage).toBe('full');
    expect(backup.sections).toHaveLength(2);
    expect(backup.sections[0].length).toBe(4);
    expect(backup.sections[0].sha256).toBe(await sha256Hex(Uint8Array.from([1, 2, 3, 4])));

    const parsed = await parseOnboardBackupText(serializeOnboardBackup(backup));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(Array.from(parsed.sections.config)).toEqual([1, 2, 3, 4]);
      expect(Array.from(parsed.sections['macro-0'])).toEqual([9, 9]);
    }
  });

  it('rejects tampered section data, root hash, truncation, unknown keys, and empty files', async () => {
    const backup = await makeBackup();
    const tampered = JSON.parse(serializeOnboardBackup(backup));
    tampered.sections[0].data = bytesToBase64(Uint8Array.from([1, 2, 3, 5]));
    expect(await parseOnboardBackupText(JSON.stringify(tampered))).toMatchObject({ ok: false });

    const badRoot = JSON.parse(serializeOnboardBackup(backup));
    badRoot.sha256 = 'b'.repeat(64);
    expect(await parseOnboardBackupText(JSON.stringify(badRoot))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('root SHA-256'),
    });

    const truncated = JSON.parse(serializeOnboardBackup(backup));
    truncated.sections[0].length = 10;
    const truncatedResult = await parseOnboardBackupText(JSON.stringify(truncated));
    expect(truncatedResult.ok).toBe(false);

    const unknownKey = JSON.parse(serializeOnboardBackup(backup));
    unknownKey.extra = true;
    expect(await parseOnboardBackupText(JSON.stringify(unknownKey))).toMatchObject({ ok: false });

    expect(await parseOnboardBackupText('')).toMatchObject({ ok: false });
    expect(await parseOnboardBackupText('not json')).toMatchObject({ ok: false });
  });

  it('enforces the size cap and strict schema', () => {
    const huge = {
      format: 'open2c-backup',
      version: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      appVersion: '2.0.0',
      driverId: '8bitdo-u2-wireless',
      controller: CONTROLLER,
      descriptorSha256: 'a'.repeat(64),
      coverage: 'full',
      sections: [
        {
          id: 'config',
          offset: 0,
          length: MAX_BACKUP_DECODED_BYTES + 1,
          encoding: 'base64',
          data: '',
          sha256: 'a'.repeat(64),
        },
      ],
      sha256: 'a'.repeat(64),
    };
    expect(BackupSchema.safeParse(huge).success).toBe(false);
    expect(
      BackupSchema.safeParse({
        ...huge,
        sections: [{ ...huge.sections[0], length: 1 }],
        coverage: 'partial',
      }).success,
    ).toBe(false);
  });

  it('builds safe backup filenames and compares sections with the current read', async () => {
    const name = backupFilename('8bitdo-u2-wireless', 'v1.09', new Date('2026-01-01T01:02:03.000Z'));
    expect(name).toBe('open2c-backup-8bitdo-u2-wireless-v1.09-2026-01-01T01-02-03-000Z.json');
    expect(backupFilename('../bad driver', 'v1/09')).not.toContain('/');

    const config = Uint8Array.from([1, 2, 3]);
    expect(compareBackupToCurrent({ config }, { config: Uint8Array.from([1, 2, 3]) })).toEqual({
      matches: true,
    });
    expect(compareBackupToCurrent({ config }, { config: Uint8Array.from([1, 2, 4]) }).matches).toBe(
      false,
    );
    expect(compareBackupToCurrent({ config }, {}).matches).toBe(false);
  });
});
