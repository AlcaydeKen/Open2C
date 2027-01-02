/**
 * Verified firmware allowlist metadata and session-only SHA-256 pin checks.
 * Pure TypeScript. Contains no binary data, no URLs, and no network paths.
 */

export interface FirmwareAllowlistEntry {
  id: string;
  label: string;
  kind: 'stock' | 'open-source';
  container: 'dat' | 'bin';
  fileSize: number;
  sha256: string;
  target: {
    normalVendorId: number;
    normalProductId: number;
    bootloaderVendorId: number;
    bootloaderProductId: number;
    bootloaderUsagePage: number;
    bootloaderIdentity: number;
  };
  headerChecks: {
    version?: number;
    flashAddress: number;
    payloadLength: number;
    productId: number;
    telinkMagic: 'KNLT';
    imageSize?: number;
  };
  notes: string;
}

const U2C_TARGET: FirmwareAllowlistEntry['target'] = {
  normalVendorId: 0x2dc8,
  normalProductId: 0x310a,
  bootloaderVendorId: 0x2dc8,
  bootloaderProductId: 0x3208,
  bootloaderUsagePage: 0x008c,
  bootloaderIdentity: 0x301b,
};

export const FIRMWARE_ALLOWLIST: readonly FirmwareAllowlistEntry[] = [
  {
    id: 'u2c-stock-1.09-dat',
    label: '8BitDo Ultimate 2C stock v1.09 (.dat)',
    kind: 'stock',
    container: 'dat',
    fileSize: 0x1241c,
    sha256: '87349e603bb92d6ae9ff6defb6f32b10de2f2d3252fe4e442fa7993f982f2a5a',
    target: U2C_TARGET,
    headerChecks: {
      version: 109,
      flashAddress: 0x6000,
      payloadLength: 0x12400,
      productId: 0x301b,
      telinkMagic: 'KNLT',
      imageSize: 0x12274,
    },
    notes: 'Stock v1.09 update container metadata only. No firmware binary is bundled.',
  },
];

export const SHA256_PIN_PATTERN = /^[0-9a-f]{64}$/;

export function isValidSha256Pin(pin: string): boolean {
  return typeof pin === 'string' && SHA256_PIN_PATTERN.test(pin);
}

export function findAllowlistEntry(
  fileSize: number,
  sha256: string,
): FirmwareAllowlistEntry | null {
  return (
    FIRMWARE_ALLOWLIST.find(
      (entry) => entry.fileSize === fileSize && entry.sha256 === sha256,
    ) ?? null
  );
}

export type FirmwareTrust =
  | { status: 'allowlist'; entry: FirmwareAllowlistEntry }
  | { status: 'user-pin' }
  | { status: 'blocked'; reason: string };

/**
 * Matches by exact size and digest first, then requires an exact user SHA-256
 * pin. A pin never bypasses size, header, target, or firewall checks.
 */
export function evaluateFirmwareTrust(input: {
  fileSize: number;
  sha256: string;
  userPin?: string | null;
}): FirmwareTrust {
  const match = findAllowlistEntry(input.fileSize, input.sha256);
  if (match) {
    return { status: 'allowlist', entry: match };
  }
  const pin = (input.userPin ?? '').trim();
  if (pin.length > 0) {
    if (!isValidSha256Pin(pin)) {
      return {
        status: 'blocked',
        reason: 'Pin SHA-256 must be exactly 64 lowercase hex characters.',
      };
    }
    if (pin !== input.sha256) {
      return {
        status: 'blocked',
        reason: 'The file SHA-256 does not match the pinned SHA-256.',
      };
    }
    return { status: 'user-pin' };
  }
  return {
    status: 'blocked',
    reason:
      'The image is not on the verified allowlist. Enter a matching SHA-256 pin to continue.',
  };
}
