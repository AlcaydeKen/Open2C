/**
 * Built-in community patch catalog for the 8BitDo Ultimate 2C stock v1.09.
 *
 * Every edit below is copied from the upstream recipe tables. No patch bytes are
 * invented here. A recipe applies only when the Stage 1 backup payload matches
 * the stock v1.09 SHA-256 and every edit stays inside [0x6000, 0x19000).
 */

import { sha256Hex } from '../onboard/sha256';
import {
  APPLICATION_END,
  APPLICATION_START,
  PAYLOAD_SIZE,
  hexAddress,
  isWritableAddress,
} from './firewall';
import { FULL_FLASH_IMAGE_SIZE } from './image';

export const U2C_STOCK_V109_PAYLOAD_SHA256 =
  'dfd443c77f831008aa453ee2c1c9cb6871c36f8947c548e61d4387fba0a9da70';

export const PATCH_CATALOG_SOURCES = {
  toolkit: {
    label: 'u2c_customfw (8bitdo-ultimate-2c-toolkit)',
    repositoryUrl: 'https://github.com/carlosbrownef-source/8bitdo-ultimate-2c-toolkit',
    sourceUrl:
      'https://github.com/carlosbrownef-source/8bitdo-ultimate-2c-toolkit/blob/main/u2c_customfw/firmware/recipes.py',
  },
  pad8lab: {
    label: 'Pad8Lab',
    repositoryUrl: 'https://github.com/JehuAlv/Pad8Lab',
    sourceUrl:
      'https://github.com/JehuAlv/Pad8Lab/blob/main/src/Pad8Lab.Core/Firmware/U2cFirmwareCatalog.cs',
  },
} as const;

export type PatchSourceId = keyof typeof PATCH_CATALOG_SOURCES;

export interface PatchEdit {
  /** Absolute flash address, not an offset inside the Stage 1 image. */
  offset: number;
  bytes: Uint8Array;
}

export interface PatchRecipe {
  id: string;
  title: string;
  description: string;
  sources: readonly PatchSourceId[];
  edits: readonly PatchEdit[];
}

function bytesFromHex(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length === 0 || clean.length % 2 !== 0) {
    throw new Error('Patch bytes must be non-empty even-length hex.');
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    const value = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
    if (!Number.isFinite(value)) {
      throw new Error('Patch bytes contain invalid hex.');
    }
    bytes[index] = value;
  }
  return bytes;
}

const CABLE_360_EDITS: readonly PatchEdit[] = [
  { offset: 0x17994, bytes: bytesFromHex('ffffff') },
  { offset: 0x17998, bytes: bytesFromHex('5e048e02') },
];

// Upstream blobs/led.bin (44 bytes) and blobs/hook.bin (4 bytes).
const DIM_LEDS_EDITS: readonly PatchEdit[] = [
  {
    offset: 0x7738,
    bytes: bytesFromHex('0065090b1a487fa10a001a4010b31a4820a18a031a4010b31a4802a18a031a400e90a299006dc0460d058000'),
  },
  { offset: 0xa43c, bytes: bytesFromHex('f7977c99') },
];

const STICK_RAW_EDITS: readonly PatchEdit[] = [0xb1f2, 0xb208, 0xb220, 0xb238].map((offset) => ({
  offset,
  bytes: bytesFromHex('00'),
}));

const FAST_SCAN_EDITS: readonly PatchEdit[] = [
  { offset: 0xd288, bytes: bytesFromHex('409c0000') },
  { offset: 0xc8e2, bytes: bytesFromHex('13aa') },
  { offset: 0xc8e6, bytes: bytesFromHex('14a2') },
  { offset: 0xc640, bytes: bytesFromHex('0bae') },
];

export const PATCH_RECIPES: readonly PatchRecipe[] = [
  {
    id: 'cable_360',
    title: 'Xbox 360 controller over cable',
    description:
      'Presents the controller as a wired Xbox 360 pad (045e:028e) when connected by cable. Keeps the stock cable product name.',
    sources: ['toolkit', 'pad8lab'],
    edits: CABLE_360_EDITS,
  },
  {
    id: 'dim_leds',
    title: 'Dimmer LEDs',
    description:
      'Lowers the brightness of the three controller lights with weak drive strength. The change is subtle.',
    sources: ['toolkit', 'pad8lab'],
    edits: DIM_LEDS_EDITS,
  },
  {
    id: 'stick_raw',
    title: 'Unfiltered stick movement',
    description:
      'Removes the stock stick filter (4 bytes), so every change counts, as in 8BitDo firmware 1.06. Stick noise also comes through.',
    sources: ['toolkit'],
    edits: STICK_RAW_EDITS,
  },
  {
    id: 'fast_scan',
    title: 'Faster button reading',
    description:
      'Reads buttons and triggers every 2.5 ms instead of 5 ms. Home hold stays 50 ms and turbo stays 30 ms. No extra debounce.',
    sources: ['toolkit'],
    edits: FAST_SCAN_EDITS,
  },
];

export interface PatchAddressRange {
  start: number;
  /** Exclusive. */
  end: number;
}

export interface PatchValidationResult {
  ok: boolean;
  reason?: string;
}

/** Returns merged, sorted absolute address ranges for one recipe. */
export function getPatchRecipeRanges(recipe: PatchRecipe): PatchAddressRange[] {
  const sorted = [...recipe.edits]
    .map((edit) => ({ start: edit.offset, end: edit.offset + edit.bytes.length }))
    .sort((left, right) => left.start - right.start);
  const merged: PatchAddressRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/** Validates that every recipe edit is a whole, bounded range in the app footprint. */
export function validatePatchRecipe(recipe: PatchRecipe): PatchValidationResult {
  if (typeof recipe.id !== 'string' || recipe.id.trim().length === 0) {
    return { ok: false, reason: 'Patch recipe id is missing.' };
  }
  if (recipe.edits.length === 0) {
    return { ok: false, reason: `Patch recipe ${recipe.id} has no edits.` };
  }
  const ranges: PatchAddressRange[] = [];
  for (const edit of recipe.edits) {
    if (!Number.isInteger(edit.offset) || edit.bytes.length === 0) {
      return { ok: false, reason: `Patch recipe ${recipe.id} has an invalid edit.` };
    }
    if (!isWritableAddress(edit.offset)) {
      return {
        ok: false,
        reason: `Patch recipe ${recipe.id} edit ${hexAddress(edit.offset)} is outside the writable application footprint.`,
      };
    }
    const end = edit.offset + edit.bytes.length;
    if (end > APPLICATION_END) {
      return {
        ok: false,
        reason: `Patch recipe ${recipe.id} edit ${hexAddress(edit.offset)} crosses ${hexAddress(APPLICATION_END)}.`,
      };
    }
    for (const existing of ranges) {
      if (edit.offset < existing.end && existing.start < end) {
        return { ok: false, reason: `Patch recipe ${recipe.id} has overlapping edits.` };
      }
    }
    ranges.push({ start: edit.offset, end });
  }
  return { ok: true };
}

export interface PatchCatalogCompatibility {
  compatible: boolean;
  reason: string | null;
}

/**
 * Checks the Stage 1 payload digest against the stock v1.09 base digest.
 * The expected digest is a parameter so unit tests can prove mismatch handling.
 */
export function evaluatePatchCatalogCompatibility(
  payloadSha256: string | null | undefined,
  expectedPayloadSha256: string = U2C_STOCK_V109_PAYLOAD_SHA256,
): PatchCatalogCompatibility {
  if (!payloadSha256) {
    return {
      compatible: false,
      reason: 'Verify the Stage 1 stock backup to check patch catalog compatibility.',
    };
  }
  if (payloadSha256 !== expectedPayloadSha256) {
    return {
      compatible: false,
      reason:
        'The Stage 1 backup payload SHA-256 is not the stock 8BitDo Ultimate 2C v1.09 base. The patch catalog stays locked; local .bin/.dat loading remains available.',
    };
  }
  return { compatible: true, reason: null };
}

export interface PatchByteDiff {
  offset: number;
  currentByte: number;
  targetByte: number;
}

export type BuildPatchedFlashResult =
  | {
      ok: true;
      image: Uint8Array;
      payloadSha256: string;
      imageSha256: string;
      changedBytes: number;
      byteDiffs: PatchByteDiff[];
      appliedRecipes: PatchRecipe[];
    }
  | { ok: false; reason: string };

export interface BuildPatchedFlashInput {
  stockImage: Uint8Array;
  recipeIds: readonly string[];
  expectedPayloadSha256?: string;
}

/** Applies verified recipes to a verified Stage 1 stock image. */
export async function buildPatchedFlashImage(
  input: BuildPatchedFlashInput,
): Promise<BuildPatchedFlashResult> {
  const { stockImage, recipeIds } = input;
  if (stockImage.length !== FULL_FLASH_IMAGE_SIZE) {
    return { ok: false, reason: 'Stage 1 stock image must be exactly 0x13000 bytes.' };
  }
  if (recipeIds.length === 0) {
    return { ok: false, reason: 'Select at least one catalog patch.' };
  }
  if (new Set(recipeIds).size !== recipeIds.length) {
    return { ok: false, reason: 'A catalog patch was selected more than once.' };
  }

  const stockPayload = stockImage.slice(0, PAYLOAD_SIZE);
  const stockPayloadSha256 = await sha256Hex(stockPayload);
  const compatibility = evaluatePatchCatalogCompatibility(
    stockPayloadSha256,
    input.expectedPayloadSha256 ?? U2C_STOCK_V109_PAYLOAD_SHA256,
  );
  if (!compatibility.compatible) {
    return { ok: false, reason: compatibility.reason ?? 'Stock v1.09 base hash check failed.' };
  }

  const recipes: PatchRecipe[] = [];
  for (const id of recipeIds) {
    const recipe = PATCH_RECIPES.find((item) => item.id === id);
    if (!recipe) {
      return { ok: false, reason: `Unknown catalog patch: ${id}.` };
    }
    const validation = validatePatchRecipe(recipe);
    if (!validation.ok) {
      return { ok: false, reason: validation.reason ?? 'Catalog patch failed firewall checks.' };
    }
    recipes.push(recipe);
  }

  const image = Uint8Array.from(stockImage);
  for (const recipe of recipes) {
    for (const edit of recipe.edits) {
      const start = edit.offset - APPLICATION_START;
      if (start < 0 || edit.offset + edit.bytes.length > APPLICATION_END) {
        return {
          ok: false,
          reason: `Catalog patch ${recipe.id} edit ${hexAddress(edit.offset)} is outside the firewall.`,
        };
      }
      image.set(edit.bytes, start);
    }
  }

  const byteDiffs: PatchByteDiff[] = [];
  for (let index = 0; index < FULL_FLASH_IMAGE_SIZE; index += 1) {
    if (stockImage[index] !== image[index]) {
      byteDiffs.push({
        offset: APPLICATION_START + index,
        currentByte: stockImage[index]!,
        targetByte: image[index]!,
      });
    }
  }

  const payloadSha256 = await sha256Hex(image.slice(0, PAYLOAD_SIZE));
  const imageSha256 = await sha256Hex(image);
  return {
    ok: true,
    image,
    payloadSha256,
    imageSha256,
    changedBytes: byteDiffs.length,
    byteDiffs,
    appliedRecipes: recipes,
  };
}
