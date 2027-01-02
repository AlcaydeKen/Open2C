import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../onboard/sha256';
import {
  buildPatchedFlashImage,
  evaluatePatchCatalogCompatibility,
  getPatchRecipeRanges,
  PATCH_RECIPES,
  U2C_STOCK_V109_PAYLOAD_SHA256,
  validatePatchRecipe,
  type PatchRecipe,
} from './patchCatalog';
import { APPLICATION_END, APPLICATION_START } from './firewall';
import { APP_PAYLOAD_SIZE, FULL_FLASH_IMAGE_SIZE } from './image';

function makeStockImage(seed = 3): Uint8Array {
  const image = new Uint8Array(FULL_FLASH_IMAGE_SIZE);
  for (let index = 0; index < image.length; index += 1) {
    image[index] = (index * 7 + seed) & 0xff;
  }
  return image;
}

async function stockPayloadSha(image: Uint8Array): Promise<string> {
  return sha256Hex(image.slice(0, APP_PAYLOAD_SIZE));
}

describe('community patch catalog metadata', () => {
  it('uses the upstream stock v1.09 payload digest', () => {
    expect(U2C_STOCK_V109_PAYLOAD_SHA256).toBe(
      'dfd443c77f831008aa453ee2c1c9cb6871c36f8947c548e61d4387fba0a9da70',
    );
  });

  it('contains only verified literal recipes with unique ids', () => {
    expect(PATCH_RECIPES.map((recipe) => recipe.id)).toEqual([
      'cable_360',
      'dim_leds',
      'stick_raw',
      'fast_scan',
    ]);
    expect(new Set(PATCH_RECIPES.map((recipe) => recipe.id)).size).toBe(
      PATCH_RECIPES.length,
    );
    for (const recipe of PATCH_RECIPES) {
      expect(recipe.sources.length).toBeGreaterThan(0);
      expect(validatePatchRecipe(recipe)).toEqual({ ok: true });
      for (const edit of recipe.edits) {
        expect(edit.offset).toBeGreaterThanOrEqual(APPLICATION_START);
        expect(edit.offset + edit.bytes.length).toBeLessThanOrEqual(APPLICATION_END);
      }
    }
  });

  it('keeps exact upstream offsets and bytes', () => {
    const byId = Object.fromEntries(PATCH_RECIPES.map((recipe) => [recipe.id, recipe]));

    expect(byId.cable_360!.edits).toEqual([
      { offset: 0x17994, bytes: new Uint8Array([0xff, 0xff, 0xff]) },
      { offset: 0x17998, bytes: new Uint8Array([0x5e, 0x04, 0x8e, 0x02]) },
    ]);

    expect(byId.dim_leds!.edits[0]!.offset).toBe(0x7738);
    expect(Array.from(byId.dim_leds!.edits[0]!.bytes)).toEqual([
      0x00, 0x65, 0x09, 0x0b, 0x1a, 0x48, 0x7f, 0xa1, 0x0a, 0x00, 0x1a, 0x40,
      0x10, 0xb3, 0x1a, 0x48, 0x20, 0xa1, 0x8a, 0x03, 0x1a, 0x40, 0x10, 0xb3,
      0x1a, 0x48, 0x02, 0xa1, 0x8a, 0x03, 0x1a, 0x40, 0x0e, 0x90, 0xa2, 0x99,
      0x00, 0x6d, 0xc0, 0x46, 0x0d, 0x05, 0x80, 0x00,
    ]);
    expect(byId.dim_leds!.edits[1]).toEqual({
      offset: 0xa43c,
      bytes: new Uint8Array([0xf7, 0x97, 0x7c, 0x99]),
    });

    expect(byId.stick_raw!.edits).toEqual(
      [0xb1f2, 0xb208, 0xb220, 0xb238].map((offset) => ({
        offset,
        bytes: new Uint8Array([0x00]),
      })),
    );

    expect(byId.fast_scan!.edits).toEqual([
      { offset: 0xd288, bytes: new Uint8Array([0x40, 0x9c, 0x00, 0x00]) },
      { offset: 0xc8e2, bytes: new Uint8Array([0x13, 0xaa]) },
      { offset: 0xc8e6, bytes: new Uint8Array([0x14, 0xa2]) },
      { offset: 0xc640, bytes: new Uint8Array([0x0b, 0xae]) },
    ]);
  });

  it('merges address ranges for display', () => {
    const dimLeds = PATCH_RECIPES.find((recipe) => recipe.id === 'dim_leds')!;
    expect(getPatchRecipeRanges(dimLeds)).toEqual([
      { start: 0x7738, end: 0x7764 },
      { start: 0xa43c, end: 0xa440 },
    ]);
  });
});

describe('patch firewall validation', () => {
  it('rejects edits below 0x6000, crossing 0x19000, overlapping, and empty edits', () => {
    const base: PatchRecipe = {
      id: 'bad',
      title: 'Bad',
      description: 'Bad',
      sources: ['toolkit'],
      edits: [{ offset: 0x7738, bytes: new Uint8Array([1]) }],
    };
    expect(validatePatchRecipe({ ...base, edits: [] }).ok).toBe(false);
    expect(
      validatePatchRecipe({ ...base, edits: [{ offset: 0x5fff, bytes: new Uint8Array([1]) }] })
        .ok,
    ).toBe(false);
    expect(
      validatePatchRecipe({
        ...base,
        edits: [{ offset: 0x18fff, bytes: new Uint8Array([1, 2]) }],
      }).ok,
    ).toBe(false);
    expect(
      validatePatchRecipe({
        ...base,
        edits: [
          { offset: 0x7000, bytes: new Uint8Array([1, 2]) },
          { offset: 0x7001, bytes: new Uint8Array([3]) },
        ],
      }).ok,
    ).toBe(false);
  });
});

describe('patch catalog compatibility and application', () => {
  it('locks when the Stage 1 payload is missing or not stock v1.09', () => {
    expect(evaluatePatchCatalogCompatibility(null).compatible).toBe(false);
    const mismatch = evaluatePatchCatalogCompatibility('0'.repeat(64));
    expect(mismatch.compatible).toBe(false);
    expect(mismatch.reason).toContain('stock');
    expect(evaluatePatchCatalogCompatibility(U2C_STOCK_V109_PAYLOAD_SHA256)).toEqual({
      compatible: true,
      reason: null,
    });
  });

  it('applies recipes only to the verified stock payload and reports exact changes', async () => {
    const stock = makeStockImage();
    const expected = await stockPayloadSha(stock);
    const result = await buildPatchedFlashImage({
      stockImage: stock,
      recipeIds: ['cable_360', 'stick_raw'],
      expectedPayloadSha256: expected,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.changedBytes).toBe(11);
    expect(result.byteDiffs).toHaveLength(11);
    const base = APPLICATION_START;
    expect(Array.from(result.image.slice(0x17994 - base, 0x17997 - base))).toEqual([
      0xff, 0xff, 0xff,
    ]);
    expect(Array.from(result.image.slice(0x17998 - base, 0x1799c - base))).toEqual([
      0x5e, 0x04, 0x8e, 0x02,
    ]);
    for (const address of [0xb1f2, 0xb208, 0xb220, 0xb238]) {
      expect(result.image[address - base]).toBe(0x00);
      expect(stock[address - base]).not.toBe(0x00);
    }
    expect(result.imageSha256).toBe(await sha256Hex(result.image));
    expect(result.payloadSha256).toBe(
      await sha256Hex(result.image.slice(0, APP_PAYLOAD_SIZE)),
    );
  });

  it('rejects a non-stock payload even when recipes are selected', async () => {
    const stock = makeStockImage();
    const result = await buildPatchedFlashImage({
      stockImage: stock,
      recipeIds: ['cable_360'],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain('stock');
    }
  });

  it('rejects unknown, duplicate, empty, and wrong-size inputs', async () => {
    const stock = makeStockImage();
    const expected = await stockPayloadSha(stock);
    const options = { stockImage: stock, expectedPayloadSha256: expected };
    expect((await buildPatchedFlashImage({ ...options, recipeIds: ['nope'] })).ok).toBe(false);
    expect(
      (await buildPatchedFlashImage({ ...options, recipeIds: ['cable_360', 'cable_360'] })).ok,
    ).toBe(false);
    expect((await buildPatchedFlashImage({ ...options, recipeIds: [] })).ok).toBe(false);
    expect(
      (
        await buildPatchedFlashImage({
          ...options,
          stockImage: stock.slice(0, 100),
          recipeIds: ['cable_360'],
        })
      ).ok,
    ).toBe(false);
  });
});
