import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { installMockHid, readDownloadText, type MockHidHandle } from './helpers';

function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function buildBackup(options: { driverId?: string; productId?: number } = {}) {
  const data = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const section = {
    id: 'image',
    offset: 0,
    length: data.length,
    encoding: 'base64' as const,
    data: data.toString('base64'),
    sha256: sha256Hex(data),
  };
  const rootDigest = sha256Hex(
    Buffer.concat([Buffer.from(`image:0:${data.length}:`, 'utf8'), data]),
  );
  return {
    format: 'open2c-backup' as const,
    version: 1 as const,
    createdAt: '2027-01-01T00:00:00.000Z',
    appVersion: '2.2.0',
    driverId: options.driverId ?? '8bitdo-u2c',
    controller: {
      vendorId: 0x2dc8,
      productId: options.productId ?? 0x310a,
      productName: '8BitDo Ultimate 2C',
      firmwareLabel: 'v1.09',
      transport: 'usb' as const,
    },
    descriptorSha256: 'a'.repeat(64),
    coverage: 'full' as const,
    sections: [section],
    sha256: rootDigest,
  };
}

test.describe('Bootloader detection and guided recovery', () => {
  test('detects a hot-plugged 2DC8:3208 bootloader device on #/onboard', async ({ page }) => {
    await installMockHid(page, { profile: 'bootloader', request: 'empty' });
    await page.goto('/#/onboard');

    const status = page.locator('[data-bootloader-status]');
    await expect(status).toHaveAttribute('data-bootloader-status', 'none');
    await expect(status).toContainText('Waiting for bootloader');

    await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      handle?.emitConnect();
    });

    await expect(status).toHaveAttribute('data-bootloader-status', 'bootloader');
    await expect(status).toContainText('Bootloader detected: 2DC8:3208 (0x008C)');
    await expect(status).toContainText('Normal writes are blocked');
    await expect(page.getByText('Bootloader detected. Entry steps are complete.')).toBeVisible();

    const sentCount = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device
          .sentReports.length ?? -1,
    );
    expect(sentCount).toBe(0);

    await page.goto('/#/connection');
    await expect(page.locator('[data-connection-driver="8bitdo-u2c"]')).toBeVisible();
    await expect(page.locator('[data-connection-tier="bootloader"]')).toHaveText(
      'Bootloader Mode',
    );
    await expect(page.locator('[data-device-driver="8bitdo-u2c"]')).toBeVisible();
    await expect(page.locator('[data-device-tier="bootloader"]')).toHaveText('Bootloader Mode');
  });

  test('Connect Bootloader Device on #/support uses bootloader-only picker filters', async ({
    page,
  }) => {
    await installMockHid(page, { profile: 'bootloader', request: 'grant' });
    await page.goto('/#/support');

    await expect(page.getByRole('heading', { name: 'Bootloader recovery' })).toBeVisible();
    await page.getByRole('button', { name: 'Connect Bootloader Device' }).click();

    const status = page.locator('[data-bootloader-status]');
    await expect(status).toContainText('Bootloader detected: 2DC8:3208 (0x008C)');

    const lastFilters = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.adapter.lastFilters ?? null;
    });
    expect(lastFilters).toEqual([{ vendorId: 0x2dc8, productId: 0x3208, usagePage: 0x008c }]);

    const sentCount = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device
          .sentReports.length ?? -1,
    );
    expect(sentCount).toBe(0);
  });

  test('shows the model entry wizard with live step feedback and unverified copy', async ({
    page,
  }) => {
    await installMockHid(page, { profile: 'bootloader', request: 'empty' });
    await page.goto('/#/onboard');

    await expect(page.getByRole('heading', { name: 'Bootloader entry wizard' })).toBeVisible();
    const current = page.locator('li[data-step-status="current"]');
    await expect(current).toContainText('1. Unplug USB');
    await expect(page.getByText('2. Hold L1 + R1 while connecting wired USB')).toBeVisible();
    await expect(page.getByText('3. Check for bootloader 2DC8:3208')).toBeVisible();

    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(current).toContainText('2. Hold L1 + R1 while connecting wired USB');
    await expect(page.locator('li[data-step-status="done"]')).toHaveCount(1);

    await page.getByRole('button', { name: 'Previous step' }).click();
    await expect(current).toContainText('1. Unplug USB');

    await page.getByRole('button', { name: 'Next step' }).click();
    await page.getByRole('button', { name: 'Reset steps' }).click();
    await expect(current).toContainText('1. Unplug USB');
    await page.getByRole('button', { name: 'Next step' }).click();
    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(current).toContainText('3. Check for bootloader 2DC8:3208');
  });

  test('validates a stock backup SHA-256 and exports a recovery receipt with no firmware bytes', async ({
    page,
  }) => {
    const backup = buildBackup();
    await installMockHid(page, { profile: 'bootloader', request: 'empty' });
    await page.goto('/#/onboard');

    await page.locator('#recovery-backup-input').setInputFiles({
      name: 'stock-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });

    await expect(
      page.getByRole('status').filter({ hasText: 'Backup verified. SHA-256 match.' }),
    ).toBeVisible();
    await expect(page.getByText(/Restore stock firmware action is unavailable/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restore stock backup' })).toHaveCount(0);

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export recovery checklist & checksum receipt' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('open2c-recovery-receipt-8bitdo-u2c.json');
    const receipt = JSON.parse(await readDownloadText(download)) as {
      format: string;
      controller: string;
      manifestId: string;
      bootloader: { vidPid: string; usagePageHex: string };
      entryComboSteps: Array<{ label: string }>;
      backup: { filename: string; sha256: string };
      checks: { sha256: string; model: string };
      restoreProtocolVerified: boolean;
      externalRecoverySteps: string[];
      notice: string;
    };
    expect(receipt.format).toBe('open2c-recovery-receipt');
    expect(receipt.controller).toBe('8BitDo Ultimate 2C');
    expect(receipt.manifestId).toBe('8bitdo-u2c');
    expect(receipt.bootloader.vidPid).toBe('2DC8:3208');
    expect(receipt.bootloader.usagePageHex).toBe('0x008C');
    expect(receipt.entryComboSteps).toHaveLength(3);
    expect(receipt.backup.filename).toBe('stock-backup.json');
    expect(receipt.backup.sha256).toBe(backup.sha256);
    expect(receipt.checks).toEqual({ sha256: 'match', model: 'match' });
    expect(receipt.restoreProtocolVerified).toBe(false);
    expect(receipt.externalRecoverySteps.length).toBeGreaterThan(0);
    expect(JSON.stringify(receipt)).not.toContain('AQIDBAUGBwg');
    expect(JSON.stringify(receipt)).not.toContain('base64');

    const sentCount = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device
          .sentReports.length ?? -1,
    );
    expect(sentCount).toBe(0);
  });

  test('downloads a baseline backup snapshot that validates and exports a receipt', async ({
    page,
  }) => {
    await installMockHid(page, { profile: 'bootloader', request: 'empty' });
    await page.goto('/#/onboard');

    await expect(
      page.getByText(/baseline configuration and probe snapshot/i),
    ).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download baseline backup' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('open2c-baseline-backup-8bitdo-u2c.json');
    const text = await readDownloadText(download);
    const baseline = JSON.parse(text) as {
      format: string;
      driverId: string;
      controller: { productName: string; firmwareLabel: string };
      sections: Array<{ id: string; data: string; sha256: string }>;
      sha256: string;
    };
    expect(baseline.format).toBe('open2c-backup');
    expect(baseline.driverId).toBe('8bitdo-u2c');
    expect(baseline.controller.productName).toBe('8BitDo Ultimate 2C');
    expect(baseline.sections).toHaveLength(1);
    expect(baseline.sections[0]!.id).toBe('baseline-snapshot');
    expect(baseline.sha256).toMatch(/^[0-9a-f]{64}$/);
    const snapshot = JSON.parse(
      Buffer.from(baseline.sections[0]!.data, 'base64').toString('utf8'),
    ) as {
      format: string;
      label: string;
      manifest: { id: string; bootloaderVidPid: string };
      device: { connected: boolean; firmwareLabel: string };
    };
    expect(snapshot.format).toBe('open2c-baseline-snapshot');
    expect(snapshot.label).toContain('Not raw flash firmware bytes');
    expect(snapshot.manifest.id).toBe('8bitdo-u2c');
    expect(snapshot.manifest.bootloaderVidPid).toBe('2DC8:3208');
    expect(snapshot.device.connected).toBe(false);
    expect(snapshot.device.firmwareLabel).toBe('Unknown');

    await expect(
      page.getByRole('status').filter({ hasText: 'Baseline configuration and probe snapshot downloaded' }),
    ).toBeVisible();

    await page.locator('#recovery-backup-input').setInputFiles({
      name: download.suggestedFilename(),
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
    await expect(
      page.getByRole('status').filter({ hasText: 'Backup verified. SHA-256 match.' }),
    ).toBeVisible();
    await expect(page.getByText(`SHA-256 ${baseline.sha256}`)).toBeVisible();

    const receiptPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export recovery checklist & checksum receipt' }).click();
    const receiptDownload = await receiptPromise;
    expect(receiptDownload.suggestedFilename()).toBe('open2c-recovery-receipt-8bitdo-u2c.json');
    const receipt = JSON.parse(await readDownloadText(receiptDownload)) as {
      backup: { filename: string; sha256: string };
      checks: { sha256: string; model: string };
    };
    expect(receipt.backup.filename).toBe('open2c-baseline-backup-8bitdo-u2c.json');
    expect(receipt.backup.sha256).toBe(baseline.sha256);
    expect(receipt.checks).toEqual({ sha256: 'match', model: 'match' });

    const sentCount = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device
          .sentReports.length ?? -1,
    );
    expect(sentCount).toBe(0);
  });

  test('rejects a tampered backup and a backup for another model', async ({ page }) => {
    const backup = buildBackup();
    const tampered = {
      ...backup,
      sections: [{ ...backup.sections[0]!, data: 'AAAAAAAAAAA=' }],
    };
    await installMockHid(page, { profile: 'bootloader', request: 'empty' });
    await page.goto('/#/onboard');

    await page.locator('#recovery-backup-input').setInputFiles({
      name: 'tampered.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(tampered)),
    });
    await expect(page.getByRole('alert').filter({ hasText: 'SHA-256' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Export recovery checklist & checksum receipt' }),
    ).toBeDisabled();

    const wrongModel = buildBackup({ driverId: '8bitdo-u2-wireless', productId: 0x310b });
    await page.locator('#recovery-backup-input').setInputFiles({
      name: 'wrong-model.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(wrongModel)),
    });
    await expect(
      page.getByRole('alert').filter({ hasText: 'not for the 8BitDo Ultimate 2C model' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Export recovery checklist & checksum receipt' }),
    ).toBeDisabled();
  });
});
