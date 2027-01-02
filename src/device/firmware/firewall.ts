/**
 * Hard address firewall for the Ultimate 2C application flash footprint.
 * Pure TypeScript, no DOM or React. Every failure throws before a packet is built.
 */

export const APPLICATION_START = 0x6000;
export const APPLICATION_END = 0x19000;
export const APPLICATION_SIZE = APPLICATION_END - APPLICATION_START;
export const SECTOR_SIZE = 0x1000;
export const SECTOR_COUNT = APPLICATION_SIZE / SECTOR_SIZE;
export const PAGE_SIZE = 0x100;
export const MAX_CHUNK_BYTES = 46;
export const PAYLOAD_SIZE = 0x12400;
export const TAIL_SIZE = 0xc00;

export class FirmwareFirewallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FirmwareFirewallError';
  }
}

function isWholeNumber(value: number): boolean {
  return Number.isInteger(value);
}

export function hexAddress(address: number): string {
  return `0x${address.toString(16).toUpperCase()}`;
}

/** True only inside the writable application footprint [0x6000, 0x19000). */
export function isWritableAddress(address: number): boolean {
  return isWholeNumber(address) && address >= APPLICATION_START && address < APPLICATION_END;
}

function assertFootprintBounded(start: number, length: number, label: string): void {
  if (!isWholeNumber(start) || !isWholeNumber(length) || length <= 0) {
    throw new FirmwareFirewallError(`${label} range is invalid.`);
  }
  const end = start + length;
  if (start < APPLICATION_START || end > APPLICATION_END) {
    throw new FirmwareFirewallError(
      `${label} ${hexAddress(start)}..${hexAddress(end)} is outside the writable application footprint ${hexAddress(APPLICATION_START)}..${hexAddress(APPLICATION_END - 1)}.`,
    );
  }
}

export function validateErase(address: number, total: number = SECTOR_SIZE): void {
  if (!isWholeNumber(address) || !isWholeNumber(total)) {
    throw new FirmwareFirewallError('Erase address and total must be whole numbers.');
  }
  if (address % SECTOR_SIZE !== 0) {
    throw new FirmwareFirewallError(
      `Erase address ${hexAddress(address)} is not aligned to a ${hexAddress(SECTOR_SIZE)} sector.`,
    );
  }
  if (total !== SECTOR_SIZE) {
    throw new FirmwareFirewallError(
      `Erase total must be exactly one ${hexAddress(SECTOR_SIZE)} sector.`,
    );
  }
  assertFootprintBounded(address, total, 'Erase target');
}

export function validateProgram(address: number, length: number): void {
  if (!isWholeNumber(address) || !isWholeNumber(length) || length < 1 || length > MAX_CHUNK_BYTES) {
    throw new FirmwareFirewallError(`Program length must be between 1 and ${MAX_CHUNK_BYTES} bytes.`);
  }
  assertFootprintBounded(address, length, 'Program target');
  const pageRemaining = PAGE_SIZE - (address % PAGE_SIZE);
  if (length > pageRemaining) {
    throw new FirmwareFirewallError(
      `Program chunk ${hexAddress(address)}..${hexAddress(address + length)} crosses a ${hexAddress(PAGE_SIZE)} flash page boundary.`,
    );
  }
}

export function validateRead(address: number, length: number): void {
  if (!isWholeNumber(address) || !isWholeNumber(length) || length < 1 || length > MAX_CHUNK_BYTES) {
    throw new FirmwareFirewallError(`Read length must be between 1 and ${MAX_CHUNK_BYTES} bytes.`);
  }
  assertFootprintBounded(address, length, 'Read target');
}

/** All 19 aligned sector addresses in ascending order. */
export function sectorAddresses(): number[] {
  return Array.from({ length: SECTOR_COUNT }, (_, index) => APPLICATION_START + index * SECTOR_SIZE);
}
