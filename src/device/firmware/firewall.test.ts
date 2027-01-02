import { describe, expect, it } from 'vitest';
import {
  APPLICATION_END,
  APPLICATION_START,
  FirmwareFirewallError,
  MAX_CHUNK_BYTES,
  SECTOR_SIZE,
  isWritableAddress,
  sectorAddresses,
  validateErase,
  validateProgram,
  validateRead,
} from './firewall';

describe('firmware address firewall', () => {
  it('accepts the writable application footprint bounds', () => {
    expect(isWritableAddress(0x6000)).toBe(true);
    expect(isWritableAddress(0x7000)).toBe(true);
    expect(isWritableAddress(0x18fff)).toBe(true);
    expect(isWritableAddress(0x6000 - 1)).toBe(false);
    expect(isWritableAddress(APPLICATION_END)).toBe(false);
    expect(isWritableAddress(0)).toBe(false);
    expect(sectorAddresses()).toHaveLength(19);
    expect(sectorAddresses()[0]).toBe(0x6000);
    expect(sectorAddresses()[18]).toBe(0x18000);
  });

  it('accepts aligned single-sector erase inside the footprint', () => {
    expect(() => validateErase(0x6000, SECTOR_SIZE)).not.toThrow();
    expect(() => validateErase(0x7000, SECTOR_SIZE)).not.toThrow();
    expect(() => validateErase(0x18000, SECTOR_SIZE)).not.toThrow();
  });

  it('rejects erase below the bootloader boundary, unaligned, or crossing the upper bound', () => {
    expect(() => validateErase(0x5fff, SECTOR_SIZE)).toThrow(FirmwareFirewallError);
    expect(() => validateErase(0x0, SECTOR_SIZE)).toThrow(FirmwareFirewallError);
    expect(() => validateErase(0x6100, SECTOR_SIZE)).toThrow(FirmwareFirewallError);
    expect(() => validateErase(0x6000, 0x2000)).toThrow(FirmwareFirewallError);
    expect(() => validateErase(0x18000, 0x2000)).toThrow(FirmwareFirewallError);
    expect(() => validateErase(0x19000, SECTOR_SIZE)).toThrow(FirmwareFirewallError);
  });

  it('rejects program writes below 0x6000, at or above 0x19000, or crossing a page', () => {
    expect(() => validateProgram(0x6000, 1)).not.toThrow();
    expect(() => validateProgram(0x5fff, 1)).toThrow(FirmwareFirewallError);
    expect(() => validateProgram(0x0, 1)).toThrow(FirmwareFirewallError);
    expect(() => validateProgram(0x18fff, 2)).toThrow(FirmwareFirewallError);
    expect(() => validateProgram(0x19000, 1)).toThrow(FirmwareFirewallError);
    expect(() => validateProgram(0x6000, 0)).toThrow(FirmwareFirewallError);
    expect(() => validateProgram(0x6000, MAX_CHUNK_BYTES + 1)).toThrow(FirmwareFirewallError);
    // 0x60F0 + 46 crosses the 0x6100 page boundary.
    expect(() => validateProgram(0x60f0, 46)).toThrow(FirmwareFirewallError);
    expect(() => validateProgram(0x60f0, 16)).not.toThrow();
  });

  it('rejects reads outside the application footprint and over 46 bytes', () => {
    expect(() => validateRead(APPLICATION_START, 46)).not.toThrow();
    expect(() => validateRead(APPLICATION_START - 1, 1)).toThrow(FirmwareFirewallError);
    expect(() => validateRead(APPLICATION_END - 1, 2)).toThrow(FirmwareFirewallError);
    expect(() => validateRead(APPLICATION_START, 47)).toThrow(FirmwareFirewallError);
    expect(() => validateRead(APPLICATION_START, 0)).toThrow(FirmwareFirewallError);
  });
});
