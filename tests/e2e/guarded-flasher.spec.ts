import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import {
  buildMockStockFlash,
  installMockHid,
  readDownloadText,
  type MockHidHandle,
} from './helpers';

function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

async function readDownloadBuffer(download: Download): Promise<Buffer> {
  const path = await download.path();
  if (!path) {
    throw new Error('Download has no local path.');
  }
  return readFile(path);
}

async function connectBootloader(
  page: Page,
  options: { firmwarePatchCatalogStockSha256?: string } = {},
) {
  await installMockHid(page, {
    profile: 'bootloader',
    request: 'grant',
    firmwareFlasherVerified: true,
    firmwarePatchCatalogStockSha256: options.firmwarePatchCatalogStockSha256,
  });
  await page.goto('/#/onboard');
  await expect(
    page.getByRole('heading', { name: 'Guarded USB firmware flasher (2DC8:3208)' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Connect Bootloader Device' }).click();
  await expect(page.locator('[data-flasher-device-status="ready"]')).toBeVisible();
}

async function sentBootloaderCommands(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
    return (handle?.device.sentReports ?? []).map(
      (report) => report.bytes[1] | (report.bytes[2] << 8),
    );
  });
}

async function readAndVerifyStage1(page: Page) {
  const downloads: Download[] = [];
  page.on('download', (download) => downloads.push(download));
  await page.getByRole('button', { name: 'Read stock flash & create backup' }).click();
  await expect.poll(() => downloads.length, { timeout: 20000 }).toBe(2);
  const binDownload = downloads.find((item) => item.suggestedFilename().endsWith('.bin'));
  const receiptDownload = downloads.find((item) => item.suggestedFilename().endsWith('.json'));
  expect(binDownload).toBeTruthy();
  expect(receiptDownload).toBeTruthy();
  const bin = await readDownloadBuffer(binDownload!);
  const receiptText = await readDownloadText(receiptDownload!);
  await expect(page.locator('[data-flasher-stage="1"]')).toHaveAttribute(
    'data-stage-status',
    'ready',
  );
  await page.locator('#flasher-backup-input').setInputFiles({
    name: binDownload!.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: bin,
  });
  await expect(page.locator('[data-flasher-stage="1"]')).toHaveAttribute(
    'data-stage-status',
    'verified',
  );
  await expect(page.getByText('Backup re-verified.')).toBeVisible();
  return {
    bin,
    receipt: JSON.parse(receiptText) as {
      format: string;
      version: number;
      manifestId: string;
      controller: { vendorId: number; productId: number; productName: string };
      bootloader: { usagePage: number; identity: number; normalProductId: number };
      flash: { start: number; length: number; sectorSize: number; sectorCount: number };
      fileName: string;
      sha256: string;
      payloadSha256: string;
      tailSha256: string;
      note: string;
    },
    binName: binDownload!.suggestedFilename(),
    receiptName: receiptDownload!.suggestedFilename(),
  };
}

test.describe('Guarded WebHID firmware flasher with mock HID', () => {
  test('Stage 1 reads stock flash, downloads .bin + receipt, and rejects a tampered re-select', async ({
    page,
  }) => {
    test.setTimeout(60000);
    await connectBootloader(page);

    const initialSent = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device
          .sentReports.length ?? -1,
    );
    expect(initialSent).toBe(0);

    const downloads: Download[] = [];
    page.on('download', (download) => downloads.push(download));
    await page.getByRole('button', { name: 'Read stock flash & create backup' }).click();
    await expect.poll(() => downloads.length, { timeout: 20000 }).toBe(2);
    const binDownload = downloads.find((item) => item.suggestedFilename().endsWith('.bin'))!;
    const receiptDownload = downloads.find((item) => item.suggestedFilename().endsWith('.json'))!;
    expect(binDownload.suggestedFilename()).toMatch(
      /^u2c-stock-flash-8bitdo-u2c-.+\.bin$/,
    );
    expect(receiptDownload.suggestedFilename()).toMatch(
      /^u2c-stock-flash-8bitdo-u2c-.+\.json$/,
    );
    const bin = await readDownloadBuffer(binDownload);
    const stock = buildMockStockFlash();
    expect(bin.equals(stock)).toBe(true);

    const receipt = JSON.parse(await readDownloadText(receiptDownload)) as {
      format: string;
      version: number;
      appVersion: string;
      manifestId: string;
      controller: { vendorId: number; productId: number };
      bootloader: {
        vendorId: number;
        productId: number;
        usagePage: number;
        identity: number;
        normalVendorId: number;
        normalProductId: number;
      };
      flash: { start: number; length: number; sectorSize: number; sectorCount: number };
      fileName: string;
      sha256: string;
      payloadSha256: string;
      tailSha256: string;
      note: string;
    };
    expect(receipt.format).toBe('open2c-flash-backup-receipt');
    expect(receipt.version).toBe(1);
    expect(receipt.appVersion).toBe('2.3.0');
    expect(receipt.manifestId).toBe('8bitdo-u2c');
    expect(receipt.controller.vendorId).toBe(0x2dc8);
    expect(receipt.controller.productId).toBe(0x3208);
    expect(receipt.bootloader).toEqual({
      vendorId: 0x2dc8,
      productId: 0x3208,
      usagePage: 0x008c,
      identity: 0x301b,
      normalVendorId: 0x2dc8,
      normalProductId: 0x310a,
    });
    expect(receipt.flash).toEqual({
      start: 0x6000,
      length: 0x13000,
      sectorSize: 0x1000,
      sectorCount: 19,
    });
    expect(receipt.fileName).toBe(binDownload.suggestedFilename());
    expect(receipt.sha256).toBe(sha256Hex(stock));
    expect(receipt.payloadSha256).toBe(sha256Hex(stock.subarray(0, 0x12400)));
    expect(receipt.tailSha256).toBe(sha256Hex(stock.subarray(0x12400)));
    expect(receipt.note).toContain('Application footprint only');
    expect(receipt.note).toContain('0x0000-0x5FFF');
    expect(receipt.note).toContain('0x19000');

    await expect(page.locator('[data-flasher-stage="1"]')).toHaveAttribute(
      'data-stage-status',
      'ready',
    );
    await expect(page.locator('[data-flasher-stage="3"]')).toHaveAttribute(
      'data-stage-status',
      'locked',
    );
    await expect(page.getByRole('button', { name: 'Flash verified image' })).toBeDisabled();

    const commands = await sentBootloaderCommands(page);
    expect(commands).toContain(8);
    expect(commands).toContain(5);
    expect(commands.some((command) => command === 3 || command === 4 || command === 7)).toBe(
      false,
    );

    // A tampered re-select fails SHA-256 re-verification.
    const tampered = Buffer.from(bin);
    tampered[0] ^= 0xff;
    await page.locator('#flasher-backup-input').setInputFiles({
      name: 'tampered.bin',
      mimeType: 'application/octet-stream',
      buffer: tampered,
    });
    await expect(page.locator('[data-flasher-stage="1"]')).toHaveAttribute(
      'data-stage-status',
      'failed',
    );
    await expect(page.locator('[data-flasher-stage="1"]').getByRole('alert')).toContainText(
      'SHA-256',
    );

    // The downloaded backup verifies and unlocks Stage 2 baseline comparison.
    await page.locator('#flasher-backup-input').setInputFiles({
      name: binDownload.suggestedFilename(),
      mimeType: 'application/octet-stream',
      buffer: bin,
    });
    await expect(page.locator('[data-flasher-stage="1"]')).toHaveAttribute(
      'data-stage-status',
      'verified',
    );
    await expect(
      page.getByText('Backup re-verified. SHA-256 matches the Stage 1 readback and receipt.'),
    ).toBeVisible();
  });

  test('Stage 2 pin validation, Stage 3 flash, stock restore, and Stage 4 reset re-enumeration', async ({
    page,
  }) => {
    test.setTimeout(60000);
    await connectBootloader(page);

    const stock = buildMockStockFlash();
    const stockSha = sha256Hex(stock);
    await readAndVerifyStage1(page);

    // Synthetic test flash is not real stock v1.09, so the patch catalog stays locked.
    await expect(page.locator('[data-flasher-patch-catalog="locked"]')).toBeVisible();
    await expect(
      page.getByText(/not the stock 8BitDo Ultimate 2C v1\.09 base/i),
    ).toBeVisible();

    const target = Buffer.from(stock);
    target[0x1000] ^= 0xff;
    target[0x1001] ^= 0x0f;
    const targetSha = sha256Hex(target);

    await page.locator('#flasher-image-input').setInputFiles({
      name: 'custom-fw.bin',
      mimeType: 'application/octet-stream',
      buffer: target,
    });

    // Unknown digest is blocked until an exact session-only SHA-256 pin is confirmed.
    await expect(page.locator('[data-flasher-trust="blocked"]')).toBeVisible();
    await expect(page.locator('[data-flasher-stage="2"]').getByRole('alert')).toContainText(
      'not on the verified allowlist',
    );
    await expect(page.locator('[data-flasher-stage="2"]')).toHaveAttribute(
      'data-stage-status',
      'blocked',
    );

    await page.locator('#flasher-pin-input').fill(targetSha);
    await expect(page.locator('[data-flasher-trust="user-pin"]')).toBeVisible();
    await expect(page.locator('[data-flasher-stage="2"]')).toHaveAttribute(
      'data-stage-status',
      'blocked',
    );
    await expect(page.locator('#flasher-pin-confirm')).toBeVisible();
    await page.locator('#flasher-pin-confirm').check();

    await expect(page.locator('[data-flasher-stage="2"]')).toHaveAttribute(
      'data-stage-status',
      'valid',
    );
    await expect(page.getByText(/Image verified\./)).toBeVisible();
    const diffTable = page.getByRole('table', { name: 'Sector diff preview' });
    await expect(diffTable).toBeVisible();
    const changedRow = diffTable.locator('tr[data-sector-address="0x7000"]');
    await expect(changedRow).toHaveAttribute('data-sector-state', 'erase + program');
    await expect(changedRow).toContainText('2');
    await expect(diffTable.locator('tr[data-sector-address="0x6000"]')).toHaveAttribute(
      'data-sector-state',
      'unchanged',
    );
    await expect(page.getByText(/Total changed bytes: 2/)).toBeVisible();

    // Stage 3 stays disabled until explicit confirmation.
    await expect(page.getByRole('button', { name: 'Flash verified image' })).toBeDisabled();
    await page.locator('#flasher-confirm-input').fill('FLASH');
    await page.getByLabel(
      'I understand that a failed flash can leave the controller in bootloader mode. Keep my Stage 1 backup.',
    ).check();
    await expect(page.locator('[data-flasher-stage="3"]')).toHaveAttribute(
      'data-stage-status',
      'ready',
    );
    await expect(page.getByRole('button', { name: 'Flash verified image' })).toBeEnabled();
    await page.getByRole('button', { name: 'Flash verified image' }).click();

    await expect(page.locator('[data-flasher-stage="3"]')).toHaveAttribute(
      'data-stage-status',
      'verified',
      { timeout: 20000 },
    );
    await expect(page.getByText(/Flash verified\./)).toBeVisible();
    await expect(page.getByText(new RegExp(`Readback SHA-256 ${targetSha}`))).toBeVisible();

    const flashed = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.getFlash() ?? [];
    });
    expect(Buffer.from(flashed).equals(target)).toBe(true);

    // Stage 4 reset is not sent during Stage 3.
    const commandsAfterFlash = await sentBootloaderCommands(page);
    expect(commandsAfterFlash.filter((command) => command === 4).length).toBe(1);
    expect(commandsAfterFlash.some((command) => command === 3)).toBe(true);
    expect(commandsAfterFlash.some((command) => command === 7)).toBe(false);

    // Restore the verified Stage 1 stock backup while still in bootloader mode.
    await page.getByRole('button', { name: 'Restore Stage 1 stock backup' }).click();
    await expect(
      page.getByText('Stage 1 stock backup restored and verified byte-for-byte.'),
    ).toBeVisible({ timeout: 20000 });
    const restored = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.getFlash() ?? [];
    });
    expect(Buffer.from(restored).equals(stock)).toBe(true);
    await expect(
      page.getByText(new RegExp(`Readback SHA-256 ${stockSha}`)).first(),
    ).toBeVisible();

    // Stage 4 reset once and verify normal-mode 2DC8:310A re-enumeration.
    await expect(page.locator('[data-flasher-stage="4"]')).toHaveAttribute(
      'data-stage-status',
      'ready',
    );
    await page.getByRole('button', { name: 'Reset bootloader & verify normal mode' }).click();
    await expect(page.locator('[data-flasher-stage="4"]')).toHaveAttribute(
      'data-stage-status',
      'verified',
      { timeout: 20000 },
    );
    await expect(page.getByText('Normal mode re-enumerated: 2DC8:310A')).toBeVisible();
    await expect(page.getByText(/Written target SHA-256/).last()).toBeVisible();
    await expect(page.getByText(/Verified at/)).toBeVisible();

    const commandsAfterReset = await sentBootloaderCommands(page);
    expect(commandsAfterReset.filter((command) => command === 7).length).toBe(1);
  });

  test('Stage 2 built-in community patch catalog applies verified edits and flashes them', async ({
    page,
  }) => {
    test.setTimeout(60000);
    const stock = buildMockStockFlash();
    const stockSha = sha256Hex(stock);
    const stockPayloadSha = sha256Hex(stock.subarray(0, 0x12400));
    await connectBootloader(page, { firmwarePatchCatalogStockSha256: stockPayloadSha });
    await readAndVerifyStage1(page);

    const catalog = page.locator('[data-flasher-patch-catalog="ready"]');
    await expect(catalog).toBeVisible();
    await expect(catalog.getByText('Stock v1.09 verified')).toBeVisible();
    await expect(catalog.locator('[data-patch-recipe]')).toHaveCount(4);

    for (const id of ['cable_360', 'dim_leds', 'stick_raw', 'fast_scan']) {
      await expect(catalog.locator(`[data-patch-output-sha="${id}"]`)).toContainText(
        /Output SHA-256 [0-9a-f]{64}/,
      );
    }

    const cableCard = catalog.locator('[data-patch-recipe="cable_360"]');
    await expect(cableCard).toContainText('0x17994–0x17996, 0x17998–0x1799B');
    await expect(cableCard.getByRole('link', { name: 'Pad8Lab' })).toHaveAttribute(
      'href',
      'https://github.com/JehuAlv/Pad8Lab/blob/main/src/Pad8Lab.Core/Firmware/U2cFirmwareCatalog.cs',
    );
    const dimCard = catalog.locator('[data-patch-recipe="dim_leds"]');
    await expect(dimCard).toContainText('0x7738–0x7763, 0xA43C–0xA43F');
    await expect(
      catalog.getByRole('link', { name: '8bitdo-ultimate-2c-toolkit', exact: true }),
    ).toHaveAttribute('href', 'https://github.com/carlosbrownef-source/8bitdo-ultimate-2c-toolkit');
    await expect(catalog.getByRole('link', { name: 'Pad8Lab', exact: true }).last()).toHaveAttribute(
      'href',
      'https://github.com/JehuAlv/Pad8Lab',
    );

    await catalog.getByLabel('Apply patch: Xbox 360 controller over cable').check();
    await expect(page.locator('[data-flasher-stage="2"]')).toHaveAttribute(
      'data-stage-status',
      'valid',
    );
    await expect(page.getByText(/Total changed bytes: 7/)).toBeVisible();

    await catalog.getByLabel('Apply patch: Unfiltered stick movement').check();
    const expected = Buffer.from(stock);
    expected.set([0xff, 0xff, 0xff], 0x17994 - 0x6000);
    expected.set([0x5e, 0x04, 0x8e, 0x02], 0x17998 - 0x6000);
    for (const address of [0xb1f2, 0xb208, 0xb220, 0xb238]) {
      expected[address - 0x6000] = 0;
    }
    const expectedSha = sha256Hex(expected);

    await expect(page.locator('[data-flasher-stage="2"]')).toHaveAttribute(
      'data-stage-status',
      'valid',
    );
    await expect(page.getByText(/Community patches verified\./)).toBeVisible();
    await expect(page.getByText(/Total changed bytes: 11/)).toBeVisible();
    await expect(page.getByText(new RegExp(`Target SHA-256 ${expectedSha}`))).toBeVisible();
    await expect(
      page.getByText(/Community patches: Xbox 360 controller over cable \+ Unfiltered stick movement/).first(),
    ).toBeVisible();
    await expect(page.locator('#flasher-pin-input')).toHaveCount(0);

    const byteDiff = page.locator('[data-flasher-byte-diff]');
    await expect(byteDiff).toBeVisible();
    await expect(byteDiff.locator('li')).toHaveCount(11);
    await expect(byteDiff.locator('li[data-diff-offset="0x17994"]')).toContainText('→ 0xFF');
    await expect(byteDiff.locator('li[data-diff-offset="0xB1F2"]')).toContainText('→ 0x00');

    const diffTable = page.getByRole('table', { name: 'Sector diff preview' });
    await expect(diffTable.locator('tr[data-sector-address="0x17000"]')).toHaveAttribute(
      'data-sector-state',
      'erase + program',
    );
    await expect(diffTable.locator('tr[data-sector-address="0xB000"]')).toHaveAttribute(
      'data-sector-state',
      'erase + program',
    );
    await expect(diffTable.locator('tr[data-sector-address="0x7000"]')).toHaveAttribute(
      'data-sector-state',
      'unchanged',
    );

    await page.locator('#flasher-confirm-input').fill('FLASH');
    await page.getByLabel(
      'I understand that a failed flash can leave the controller in bootloader mode. Keep my Stage 1 backup.',
    ).check();
    await expect(page.locator('[data-flasher-stage="3"]')).toHaveAttribute(
      'data-stage-status',
      'ready',
    );
    await page.getByRole('button', { name: 'Flash verified image' }).click();

    await expect(page.locator('[data-flasher-stage="3"]')).toHaveAttribute(
      'data-stage-status',
      'verified',
      { timeout: 20000 },
    );
    await expect(page.getByText(new RegExp(`Readback SHA-256 ${expectedSha}`))).toBeVisible();
    const flashed = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.getFlash() ?? [];
    });
    expect(Buffer.from(flashed).equals(expected)).toBe(true);

    await page.getByRole('button', { name: 'Restore Stage 1 stock backup' }).click();
    await expect(
      page.getByText('Stage 1 stock backup restored and verified byte-for-byte.'),
    ).toBeVisible({ timeout: 20000 });
    const restored = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.getFlash() ?? [];
    });
    expect(Buffer.from(restored).equals(stock)).toBe(true);
    await expect(page.getByText(new RegExp(`Readback SHA-256 ${stockSha}`)).first()).toBeVisible();
  });
});
