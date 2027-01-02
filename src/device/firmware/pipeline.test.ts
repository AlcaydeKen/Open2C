import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../onboard/sha256';
import { APPLICATION_SIZE, APPLICATION_START } from './firewall';
import {
  CONTROLLER_BOOTLOADER_IDENTITY,
  DONGLE_BOOTLOADER_IDENTITY,
} from './protocol';
import {
  executeGuardedWrite,
  readStockFlash,
  resetAndVerifyNormalMode,
  type FlashProgress,
} from './pipeline';
import type { BootloaderTransport } from './transport';

function makeImage(seed = 1): Uint8Array {
  const image = new Uint8Array(APPLICATION_SIZE);
  for (let index = 0; index < image.length; index += 1) {
    image[index] = (index * 11 + seed) & 0xff;
  }
  return image;
}

class FakeTransport implements BootloaderTransport {
  flash: Uint8Array;
  identity = CONTROLLER_BOOTLOADER_IDENTITY;
  identifyCalls = 0;
  eraseCalls = 0;
  programCalls = 0;
  resetCalls = 0;
  closeCalls = 0;
  readCalls = 0;
  eraseAddresses: number[] = [];
  programAddresses: number[] = [];

  skipEraseFill = false;
  failEraseAt: number | null = null;
  failProgramAt: number | null = null;
  resetError: Error | null = null;
  corruptTargetAddressOnProgram: number | null = null;
  corruptUnchangedOnReadAfterProgramAddress: number | null = null;

  constructor(image: Uint8Array = makeImage()) {
    this.flash = Uint8Array.from(image);
  }

  async identify(): Promise<number> {
    this.identifyCalls += 1;
    return this.identity;
  }

  async readFlash(address: number, length: number): Promise<Uint8Array> {
    this.readCalls += 1;
    const offset = address - APPLICATION_START;
    const chunk = Uint8Array.from(this.flash.slice(offset, offset + length));
    if (
      this.programCalls > 0 &&
      this.corruptUnchangedOnReadAfterProgramAddress !== null &&
      address <= this.corruptUnchangedOnReadAfterProgramAddress &&
      this.corruptUnchangedOnReadAfterProgramAddress < address + length
    ) {
      const index = this.corruptUnchangedOnReadAfterProgramAddress - address;
      chunk[index] ^= 0xff;
    }
    return chunk;
  }

  async eraseSector(address: number): Promise<void> {
    this.eraseCalls += 1;
    this.eraseAddresses.push(address);
    if (this.failEraseAt === address) {
      throw new Error('Erase rejected by test transport.');
    }
    if (!this.skipEraseFill) {
      const offset = address - APPLICATION_START;
      this.flash.fill(0xff, offset, offset + 0x1000);
    }
  }

  async program(address: number, data: Uint8Array): Promise<void> {
    this.programCalls += 1;
    this.programAddresses.push(address);
    if (this.failProgramAt === address) {
      throw new Error('Program rejected by test transport.');
    }
    const offset = address - APPLICATION_START;
    this.flash.set(data, offset);
    if (
      this.corruptTargetAddressOnProgram !== null &&
      address <= this.corruptTargetAddressOnProgram &&
      this.corruptTargetAddressOnProgram < address + data.length
    ) {
      this.flash[this.corruptTargetAddressOnProgram - APPLICATION_START] ^= 0xff;
    }
  }

  async reset(): Promise<void> {
    this.resetCalls += 1;
    if (this.resetError) {
      throw this.resetError;
    }
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
  }
}

async function prepareTarget(): Promise<{
  stock: Uint8Array;
  target: Uint8Array;
  stockSha: string;
  targetSha: string;
}> {
  const stock = makeImage();
  const target = Uint8Array.from(stock);
  target[0x1000] ^= 0xff;
  target[0x12000] ^= 0x0f;
  return {
    stock,
    target,
    stockSha: await sha256Hex(stock),
    targetSha: await sha256Hex(target),
  };
}

describe('guarded flasher pipeline', () => {
  it('reads the full stock footprint and reports all three SHA-256 values', async () => {
    const stock = makeImage();
    const transport = new FakeTransport(stock);
    const progress: FlashProgress[] = [];
    const outcome = await readStockFlash({
      transport,
      onProgress: (item) => progress.push(item),
    });
    expect(outcome.status).toBe('verified');
    if (outcome.status !== 'verified') return;
    expect(outcome.result.identity).toBe(CONTROLLER_BOOTLOADER_IDENTITY);
    expect(outcome.result.image).toEqual(stock);
    expect(outcome.result.sha256).toBe(await sha256Hex(stock));
    expect(outcome.result.payloadSha256).toBe(await sha256Hex(stock.slice(0, 0x12400)));
    expect(outcome.result.tailSha256).toBe(await sha256Hex(stock.slice(0x12400)));
    expect(transport.identifyCalls).toBe(1);
    expect(transport.eraseCalls).toBe(0);
    expect(transport.programCalls).toBe(0);
    expect(transport.resetCalls).toBe(0);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1]!.bytesRead).toBe(APPLICATION_SIZE);
  });

  it('rejects wrong and dongle identities before any read or write', async () => {
    const transport = new FakeTransport();
    transport.identity = DONGLE_BOOTLOADER_IDENTITY;
    const read = await readStockFlash({ transport });
    expect(read.status).toBe('failed');
    if (read.status === 'failed') {
      expect(read.phase).toBe('identity');
      expect(read.reason).toContain('0x301C');
    }
    expect(transport.readCalls).toBe(0);
    expect(transport.eraseCalls).toBe(0);

    const write = await executeGuardedWrite({
      transport,
      target: makeImage(),
      targetSha256: 'a'.repeat(64),
    });
    expect(write.status).toBe('failed');
    if (write.status === 'failed') {
      expect(write.phase).toBe('identity');
    }
    expect(transport.eraseCalls).toBe(0);
  });

  it('writes only differing sectors, verifies readback, and never resets', async () => {
    const { stock, target, stockSha, targetSha } = await prepareTarget();
    const transport = new FakeTransport(stock);
    const progress: FlashProgress[] = [];
    const outcome = await executeGuardedWrite({
      transport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
      onProgress: (item) => progress.push(item),
    });
    expect(outcome.status).toBe('verified');
    if (outcome.status !== 'verified') return;
    expect(outcome.readbackSha256).toBe(targetSha);
    expect(outcome.targetSha256).toBe(targetSha);
    expect(outcome.changedSectors).toEqual([0x7000, 0x18000]);
    expect(transport.flash).toEqual(target);
    expect(transport.eraseAddresses).toEqual([0x7000, 0x18000]);
    expect(transport.eraseCalls).toBe(2);
    expect(transport.programCalls).toBeGreaterThan(0);
    expect(transport.resetCalls).toBe(0);
    expect(progress.some((item) => item.stage === 'erase')).toBe(true);
    expect(progress.some((item) => item.stage === 'program')).toBe(true);
    expect(progress.some((item) => item.stage === 'verify')).toBe(true);
  });

  it('blocks Stage 3 when current flash no longer matches the Stage 1 baseline', async () => {
    const { stock, target, stockSha, targetSha } = await prepareTarget();
    const transport = new FakeTransport(stock);
    transport.flash[0] ^= 0xff;
    const outcome = await executeGuardedWrite({
      transport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('preflight');
      expect(outcome.reason).toContain('Stage 1 baseline');
    }
    expect(transport.eraseCalls).toBe(0);
    expect(transport.programCalls).toBe(0);
  });

  it('blocks when there is no sector diff', async () => {
    const { stock, stockSha } = await prepareTarget();
    const transport = new FakeTransport(stock);
    const outcome = await executeGuardedWrite({
      transport,
      target: stock,
      targetSha256: stockSha,
      expectedCurrentSha256: stockSha,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('diff');
      expect(outcome.reason).toContain('No changes');
    }
    expect(transport.eraseCalls).toBe(0);
  });

  it('stops when the erase blank check is not all 0xFF and does not retry', async () => {
    const { stock, target, stockSha, targetSha } = await prepareTarget();
    const transport = new FakeTransport(stock);
    transport.skipEraseFill = true;
    const outcome = await executeGuardedWrite({
      transport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('blank-check');
      expect(outcome.sectorAddress).toBe(0x7000);
    }
    expect(transport.eraseCalls).toBe(1);
    expect(transport.programCalls).toBe(0);
    expect(transport.resetCalls).toBe(0);
  });

  it('stops on sector readback mismatch before reset', async () => {
    const { stock, target, stockSha, targetSha } = await prepareTarget();
    const transport = new FakeTransport(stock);
    transport.corruptTargetAddressOnProgram = 0x7000;
    const outcome = await executeGuardedWrite({
      transport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('sector-readback');
      expect(outcome.sectorAddress).toBe(0x7000);
      expect(outcome.offset).toBe(0x7000);
    }
    expect(transport.eraseCalls).toBe(1);
    expect(transport.resetCalls).toBe(0);
  });

  it('stops on full readback hash mismatch in an untouched sector', async () => {
    const { stock, target, stockSha, targetSha } = await prepareTarget();
    const transport = new FakeTransport(stock);
    transport.corruptUnchangedOnReadAfterProgramAddress = 0x8000;
    const outcome = await executeGuardedWrite({
      transport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('verify');
      expect(outcome.reason).toContain('readback');
    }
    expect(transport.resetCalls).toBe(0);
  });

  it('does not retry erase or program failures', async () => {
    const { stock, target, stockSha, targetSha } = await prepareTarget();
    const eraseTransport = new FakeTransport(stock);
    eraseTransport.failEraseAt = 0x7000;
    const eraseOutcome = await executeGuardedWrite({
      transport: eraseTransport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
    });
    expect(eraseOutcome.status).toBe('failed');
    if (eraseOutcome.status === 'failed') {
      expect(eraseOutcome.phase).toBe('erase');
    }
    expect(eraseTransport.eraseCalls).toBe(1);
    expect(eraseTransport.programCalls).toBe(0);

    const programTransport = new FakeTransport(stock);
    programTransport.failProgramAt = 0x7000;
    const programOutcome = await executeGuardedWrite({
      transport: programTransport,
      target,
      targetSha256: targetSha,
      expectedCurrentSha256: stockSha,
    });
    expect(programOutcome.status).toBe('failed');
    if (programOutcome.status === 'failed') {
      expect(programOutcome.phase).toBe('program');
    }
    expect(programTransport.programCalls).toBe(1);
    expect(programTransport.resetCalls).toBe(0);
  });

  it('resets once and verifies normal-mode 2DC8:310A re-enumeration', async () => {
    const transport = new FakeTransport();
    let present = false;
    const outcome = await resetAndVerifyNormalMode({
      transport,
      timeoutMs: 200,
      pollIntervalMs: 5,
      isNormalModePresent: async () => present,
      subscribe: (listener) => {
        setTimeout(() => {
          present = true;
          listener();
        }, 5);
        return () => {};
      },
    });
    expect(outcome).toEqual({ status: 'verified', reenumerated: true });
    expect(transport.resetCalls).toBe(1);
    expect(transport.closeCalls).toBe(1);
  });

  it('does not claim success when normal mode does not appear after reset', async () => {
    const transport = new FakeTransport();
    const outcome = await resetAndVerifyNormalMode({
      transport,
      timeoutMs: 25,
      pollIntervalMs: 5,
      isNormalModePresent: async () => false,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('reset');
      expect(outcome.reason).toContain('2DC8:310A');
    }
    expect(transport.resetCalls).toBe(1);
  });

  it('does not retry a failing reset command', async () => {
    const transport = new FakeTransport();
    transport.resetError = new Error('Reset failed.');
    const outcome = await resetAndVerifyNormalMode({
      transport,
      timeoutMs: 25,
      pollIntervalMs: 5,
      isNormalModePresent: async () => true,
    });
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.phase).toBe('reset');
    }
    expect(transport.resetCalls).toBe(1);
  });
});
