import { describe, expect, it } from 'vitest';
import { compileMacroPayload, type CompiledMacroPayload, type MacroProfile } from '../../domain/macros';
import {
  U2_CONFIG_RECORD_LENGTH,
  U2_MAX_DATA_BYTES,
  U2_PAYLOAD_LENGTH,
  applyUltimate2Edits,
  buildUltimate2Request,
  compileUltimate2Macro,
  crc16Modbus,
  isUltimate2WritableOffset,
  parseUltimate2Config,
  parseUltimate2Reply,
  profileNameOffset,
  triggerRangeOffset,
} from './ultimate2';

function makeRecord(): Uint8Array {
  return new Uint8Array(U2_CONFIG_RECORD_LENGTH);
}

function makeReply(command: number, data: Uint8Array, total = 1592, offset = 0) {
  const payload = new Uint8Array(17 + data.length);
  payload[0] = 0x04;
  payload[1] = 0x04;
  payload[2] = 0x00;
  payload[3] = command & 0xff;
  payload[4] = (command >>> 8) & 0xff;
  payload[5] = data.length & 0xff;
  payload[6] = (data.length >>> 8) & 0xff;
  const crc = crc16Modbus(data);
  payload[7] = crc & 0xff;
  payload[8] = (crc >>> 8) & 0xff;
  payload[9] = total & 0xff;
  payload[10] = (total >>> 8) & 0xff;
  payload[11] = 0;
  payload[12] = 0;
  payload[13] = offset & 0xff;
  payload[14] = (offset >>> 8) & 0xff;
  payload[15] = 0;
  payload[16] = 0;
  payload.set(data, 17);
  return payload;
}

describe('Ultimate 2 request/reply codec', () => {
  it('computes CRC-16/MODBUS', () => {
    expect(crc16Modbus(new TextEncoder().encode('123456789'))).toBe(0x4b37);
    expect(crc16Modbus(new Uint8Array(0))).toBe(0xffff);
  });

  it('builds a 63-byte request payload with little-endian fields and CRC', () => {
    const data = Uint8Array.from([1, 2, 3, 4]);
    const payload = buildUltimate2Request({
      command: 0x0003,
      sub: 2,
      total: 1592,
      offset: 176,
      data,
    });
    expect(payload).toHaveLength(U2_PAYLOAD_LENGTH);
    expect(payload[0]).toBe(0x04);
    expect(payload[1] | (payload[2] << 8)).toBe(0x0003);
    expect(payload[3] | (payload[4] << 8)).toBe(2);
    expect(payload[5] | (payload[6] << 8)).toBe(4);
    expect(payload[7] | (payload[8] << 8)).toBe(crc16Modbus(data));
    expect(payload[13] | (payload[14] << 8)).toBe(176);
    expect(Array.from(payload.slice(17, 21))).toEqual([1, 2, 3, 4]);
    expect(() =>
      buildUltimate2Request({ command: 1, data: new Uint8Array(U2_MAX_DATA_BYTES + 1) }),
    ).toThrow('45');
  });

  it('parses replies and rejects malformed frames', () => {
    const data = Uint8Array.from([9, 8, 7]);
    const parsed = parseUltimate2Reply(makeReply(0x0002, data, 1592, 45));
    expect(parsed).not.toBeNull();
    expect(parsed?.command).toBe(0x0002);
    expect(parsed?.length).toBe(3);
    expect(parsed?.crcValid).toBe(true);
    expect(parsed?.total).toBe(1592);
    expect(parsed?.offset).toBe(45);
    expect(Array.from(parsed?.data ?? [])).toEqual([9, 8, 7]);

    const badCrc = makeReply(0x0002, data);
    badCrc[7] ^= 0xff;
    expect(parseUltimate2Reply(badCrc)?.crcValid).toBe(false);
    expect(parseUltimate2Reply(new Uint8Array(8))).toBeNull();
    const badMarker = makeReply(0x0002, data);
    badMarker[0] = 0x03;
    expect(parseUltimate2Reply(badMarker)).toBeNull();
    const shortData = makeReply(0x0002, new Uint8Array(4));
    shortData[5] = 20;
    expect(parseUltimate2Reply(shortData)).toBeNull();
  });
});

describe('Ultimate 2 config record allowlist', () => {
  it('allowlists only profile name and trigger range bytes', () => {
    for (let slot = 0; slot < 3; slot += 1) {
      const nameStart = profileNameOffset(slot);
      expect(isUltimate2WritableOffset(nameStart)).toBe(true);
      expect(isUltimate2WritableOffset(nameStart + 31)).toBe(true);
      const rangeStart = triggerRangeOffset(slot);
      expect(isUltimate2WritableOffset(rangeStart)).toBe(true);
      expect(isUltimate2WritableOffset(rangeStart + 3)).toBe(true);
      expect(isUltimate2WritableOffset(rangeStart + 4)).toBe(false);
    }
    expect(isUltimate2WritableOffset(112)).toBe(false);
    expect(isUltimate2WritableOffset(0)).toBe(false);
    expect(isUltimate2WritableOffset(1591)).toBe(false);
    expect(isUltimate2WritableOffset(-1)).toBe(false);
  });

  it('round-trips names and trigger ranges while preserving protected bytes', () => {
    const record = makeRecord();
    record.fill(0xaa);
    const result = applyUltimate2Edits(record, [
      { slotIndex: 1, name: 'Racing', triggerRange: { leftStart: 10, leftEnd: 200, rightStart: 20, rightEnd: 220 } },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const slots = parseUltimate2Config(result.record);
    expect(slots).not.toBeNull();
    expect(slots?.[1].name).toBe('Racing');
    expect(slots?.[1].triggerRange).toEqual({ leftStart: 10, leftEnd: 200, rightStart: 20, rightEnd: 220 });
    // Protected bytes keep the original 0xaa value.
    expect(result.record[0]).toBe(0xaa);
    expect(result.record[profileNameOffset(1) + 31]).toBe(0);
    expect(result.record[profileNameOffset(1) + 32]).toBe(0xaa);
    expect(result.record[triggerRangeOffset(1) + 4]).toBe(0xaa);
    // Original record is not mutated.
    expect(record[triggerRangeOffset(1)]).toBe(0xaa);
  });

  it('rejects invalid names, ranges, slots, and malformed records', () => {
    const record = makeRecord();
    expect(applyUltimate2Edits(record, [{ slotIndex: 3, name: 'A' }]).ok).toBe(false);
    expect(applyUltimate2Edits(record, [{ slotIndex: 0, name: '' }]).ok).toBe(false);
    expect(applyUltimate2Edits(record, [{ slotIndex: 0, name: '12345678901234567' }]).ok).toBe(false);
    expect(
      applyUltimate2Edits(record, [
        { slotIndex: 0, triggerRange: { leftStart: 200, leftEnd: 10, rightStart: 0, rightEnd: 10 } },
      ]).ok,
    ).toBe(false);
    expect(
      applyUltimate2Edits(record, [
        { slotIndex: 0, triggerRange: { leftStart: 0, leftEnd: 300, rightStart: 0, rightEnd: 10 } },
      ]).ok,
    ).toBe(false);
    expect(applyUltimate2Edits(new Uint8Array(10), [])).toEqual({
      ok: false,
      reason: 'Config record must be 1592 bytes.',
    });
    expect(parseUltimate2Config(new Uint8Array(10))).toBeNull();
  });
});

describe('Ultimate 2 macro compiler', () => {
  function makePayload(steps: CompiledMacroPayload['steps'], durationFrames = 300): CompiledMacroPayload {
    const profile: MacroProfile = {
      id: '00000000-0000-4000-8000-000000000000',
      name: 'Test macro',
      durationFrames,
      loopMode: 'once',
      loopCount: 1,
      steps,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    return compileMacroPayload(profile);
  }

  it('compiles allowlisted button steps deterministically', () => {
    const payload = makePayload([
      { kind: 'button', button: 'a', startFrame: 0, durationFrames: 10 },
      { kind: 'button', button: 'up', startFrame: 20, durationFrames: 5 },
    ]);
    const first = compileUltimate2Macro(payload);
    const second = compileUltimate2Macro(payload);
    expect(first.ok).toBe(true);
    if (!first.ok || !second.ok) {
      return;
    }
    expect(Array.from(first.bytes)).toEqual(Array.from(second.bytes));
    expect(Array.from(first.bytes.slice(0, 4))).toEqual([0x55, 0x32, 0x4d, 0x31]);
    expect(first.bytes[7]).toBe(2);
  });

  it('rejects unsupported step kinds, excess steps, and excess duration', () => {
    const stick = compileUltimate2Macro(
      makePayload([{ kind: 'stick', stick: 'left', direction: 'up', startFrame: 0, durationFrames: 4 }]),
    );
    expect(stick.ok).toBe(false);
    if (!stick.ok) {
      expect(stick.reason).toContain('Unsupported macro step kind');
    }
    const trigger = compileUltimate2Macro(
      makePayload([{ kind: 'trigger', trigger: 'left', value: 1, startFrame: 0, durationFrames: 4 }]),
    );
    expect(trigger.ok).toBe(false);

    const manySteps = Array.from({ length: 33 }, (_, index) => ({
      kind: 'button' as const,
      button: 'a' as const,
      startFrame: index,
      durationFrames: 1,
    }));
    const tooMany = compileUltimate2Macro(makePayload(manySteps, 400));
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.reason).toContain('33 steps');
    }

    const tooLong = compileUltimate2Macro(makePayload([], 601));
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(tooLong.reason).toContain('601 frames');
    }
  });
});
