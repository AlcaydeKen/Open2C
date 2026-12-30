/** Pure app-only button remap helpers. Maps stay one-to-one over the 15 buttons. */
import {
  BUTTON_IDS,
  createEmptyButtons,
  type ButtonId,
  type ButtonState,
} from './input';
import type { RemapEntry } from './schemas';

export function isIdentityRemap(remap: readonly RemapEntry[] | undefined): boolean {
  return !remap || remap.every((entry) => entry.from === entry.to);
}

/** Returns the mapped output button for a physical button. Missing entries are identity. */
export function getRemapTarget(
  remap: readonly RemapEntry[] | undefined,
  from: ButtonId,
): ButtonId {
  return remap?.find((entry) => entry.from === from)?.to ?? from;
}

/** Maps pressed physical buttons to their mapped output buttons. */
export function remapPressedButtons(
  buttons: ButtonState,
  remap: readonly RemapEntry[] | undefined,
): ButtonState {
  const mapped = createEmptyButtons();
  for (const id of BUTTON_IDS) {
    if (buttons[id]) {
      mapped[getRemapTarget(remap, id)] = true;
    }
  }
  return mapped;
}

/**
 * Sets the target for one source button. If another source already uses the
 * target, the two mappings swap so the map stays one-to-one. Choosing the same
 * button removes the entry (identity).
 */
export function applyRemapChoice(
  remap: readonly RemapEntry[] | undefined,
  from: ButtonId,
  to: ButtonId,
): RemapEntry[] {
  const current = new Map<ButtonId, ButtonId>();
  for (const entry of remap ?? []) {
    if (entry.from !== entry.to) {
      current.set(entry.from, entry.to);
    }
  }

  if (from === to) {
    current.delete(from);
  } else if (current.get(from) !== to) {
    const oldTarget = current.get(from) ?? from;
    const other = [...current.entries()].find(
      ([source, target]) => source !== from && target === to,
    )?.[0];
    if (other !== undefined) {
      current.delete(other);
      if (oldTarget !== other) {
        current.set(other, oldTarget);
      }
    }
    current.set(from, to);
  }

  const next: RemapEntry[] = [];
  for (const id of BUTTON_IDS) {
    const target = current.get(id);
    if (target !== undefined && target !== id) {
      next.push({ from: id, to: target });
    }
  }
  return next;
}

export function resetRemap(): RemapEntry[] {
  return [];
}
