import { describe, expect, it } from 'vitest';
import { createEmptyButtons, type ButtonState } from './input';
import type { RemapEntry } from './schemas';
import {
  applyRemapChoice,
  getRemapTarget,
  isIdentityRemap,
  remapPressedButtons,
  resetRemap,
} from './remap';

describe('remap helpers', () => {
  it('treats missing and empty remaps as identity', () => {
    expect(isIdentityRemap(undefined)).toBe(true);
    expect(isIdentityRemap([])).toBe(true);
    expect(isIdentityRemap([{ from: 'a', to: 'b' }])).toBe(false);
    expect(getRemapTarget(undefined, 'a')).toBe('a');
    expect(getRemapTarget([], 'x')).toBe('x');
    expect(getRemapTarget([{ from: 'a', to: 'b' }], 'a')).toBe('b');
  });

  it('maps pressed buttons without changing the source state', () => {
    const buttons: ButtonState = { ...createEmptyButtons(), a: true, x: true };
    const mapped = remapPressedButtons(buttons, [{ from: 'a', to: 'b' }]);

    expect(mapped.b).toBe(true);
    expect(mapped.x).toBe(true);
    expect(mapped.a).toBe(false);
    expect(buttons.a).toBe(true);
  });

  it('sets a mapping and removes it when choosing the same button', () => {
    const one = applyRemapChoice([], 'a', 'b');
    expect(one).toEqual([{ from: 'a', to: 'b' }]);

    const back = applyRemapChoice(one, 'a', 'a');
    expect(back).toEqual([]);
  });

  it('swaps two mappings when the chosen target is already used', () => {
    const one = applyRemapChoice([], 'a', 'b');
    expect(one).toEqual([{ from: 'a', to: 'b' }]);

    const two = applyRemapChoice(one, 'x', 'b');
    expect(two).toEqual([
      { from: 'a', to: 'x' },
      { from: 'x', to: 'b' },
    ]);
    expect(getRemapTarget(two, 'a')).toBe('x');
    expect(getRemapTarget(two, 'x')).toBe('b');
  });

  it('keeps an existing one-to-one chain when a third button takes a target', () => {
    const chain: RemapEntry[] = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'y' },
    ];
    const next = applyRemapChoice(chain, 'x', 'y');
    expect(next).toEqual([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'x' },
      { from: 'x', to: 'y' },
    ]);
  });

  it('does nothing when the source already maps to the target', () => {
    const remap: RemapEntry[] = [{ from: 'a', to: 'b' }];
    expect(applyRemapChoice(remap, 'a', 'b')).toEqual(remap);
  });

  it('resets to an empty identity remap', () => {
    expect(resetRemap()).toEqual([]);
  });
});
