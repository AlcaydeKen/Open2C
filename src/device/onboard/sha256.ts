/** Web Crypto SHA-256 and base64 helpers. No new dependencies. */

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const byte1 = bytes[index];
    const has2 = index + 1 < bytes.length;
    const has3 = index + 2 < bytes.length;
    const byte2 = has2 ? bytes[index + 1] : 0;
    const byte3 = has3 ? bytes[index + 2] : 0;
    output += BASE64_ALPHABET[byte1 >> 2];
    output += BASE64_ALPHABET[((byte1 & 0x03) << 4) | (byte2 >> 4)];
    output += has2 ? BASE64_ALPHABET[((byte2 & 0x0f) << 2) | (byte3 >> 6)] : '=';
    output += has3 ? BASE64_ALPHABET[byte3 & 0x3f] : '=';
  }
  return output;
}

export function base64ToBytes(input: string): Uint8Array | null {
  if (typeof input !== 'string' || input.length % 4 !== 0) {
    return null;
  }
  const clean = input.replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(clean)) {
    return null;
  }
  const output: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const value = BASE64_ALPHABET.indexOf(char);
    if (value < 0) {
      return null;
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(output);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

export function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }
  return true;
}
