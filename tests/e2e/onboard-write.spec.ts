import { expect, test, type Page } from '@playwright/test';
import {
  installMockHid,
  readDownloadText,
  type MockHidHandle,
  type MockHidOptions,
} from './helpers';

async function connectUltimate2(page: Page, options: MockHidOptions = {}) {
  await installMockHid(page, {
    request: 'grant',
    profile: 'ultimate2',
    onboardVerified: true,
    ...options,
  });
  await page.goto('/#/connection');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Onboard writer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Onboard writer', level: 1 })).toBeVisible();
  await expect(page.getByText('Onboard Read/Write ready (mock verified)')).toBeVisible();
  await expect(page.getByLabel('Slot 1 profile name')).toHaveValue('Profile 1');
}

async function readSentCommands(page: Page) {
  return page.evaluate(() => {
    const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
    return (handle?.device.sentReports ?? []).map((report) => ({
      reportId: report.reportId,
      command: report.bytes[1] | (report.bytes[2] << 8),
    }));
  });
}

async function downloadAndReverifyBackup(page: Page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download full backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^open2c-backup-8bitdo-u2-wireless-/);
  const text = await readDownloadText(download);
  const backup = JSON.parse(text) as {
    format: string;
    version: number;
    coverage: string;
    sections: Array<{ id: string; length: number; data: string }>;
    sha256: string;
  };
  expect(backup.format).toBe('open2c-backup');
  expect(backup.version).toBe(1);
  expect(backup.coverage).toBe('full');
  expect(backup.sections[0].id).toBe('config');
  expect(backup.sections[0].length).toBe(1592);
  const path = await download.path();
  if (!path) {
    throw new Error('Backup download has no local path.');
  }
  await page.locator('input[type="file"]:not(#recovery-backup-input)').setInputFiles(path);
  await expect(
    page.getByText('Backup verified and matches the current controller record.'),
  ).toBeVisible();
  return { backup, path };
}

async function fillConfirmDialog(page: Page, label: 'Write to controller' | 'Restore backup') {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: label })).toBeDisabled();
  await dialog.getByLabel('I saved and verified the backup').check();
  await dialog.getByLabel('This changes hardware settings').check();
  await dialog.getByLabel('I understand the warranty and online-game risk').check();
  await dialog.getByLabel('Type WRITE to confirm').fill('WRITE');
  await expect(dialog.getByRole('button', { name: label })).toBeEnabled();
  await dialog.getByRole('button', { name: label }).click();
}

test.describe('Guarded onboard write engine with mock HID', () => {
  test('backup download, re-verify, diff, confirmation, write, read-back, commit, verify', async ({
    page,
  }) => {
    await connectUltimate2(page);
    await downloadAndReverifyBackup(page);

    // Only config reads have been sent so far (no writes or commits).
    let commands = await readSentCommands(page);
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.some((entry) => entry.command === 3 || entry.command === 4)).toBe(false);

    await page.getByLabel('Slot 1 profile name').fill('Race');
    await page.getByRole('button', { name: 'Prepare write' }).click();
    await expect(page.getByText('Slot 1 profile name').first()).toBeVisible();
    await expect(page.getByRole('table', { name: 'Byte-level diff preview' })).toBeVisible();

    commands = await readSentCommands(page);
    expect(commands.some((entry) => entry.command === 3 || entry.command === 4)).toBe(false);

    await page.getByRole('button', { name: 'Continue to confirmation' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Confirm onboard write' })).toBeVisible();
    await expect(dialog.getByText('Proposed SHA-256')).toBeVisible();
    await fillConfirmDialog(page, 'Write to controller');

    await expect(
      page.getByText('Write verified. Make a new backup before the next write.'),
    ).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Verified\./ })).toBeVisible();

    commands = await readSentCommands(page);
    expect(commands.some((entry) => entry.command === 3)).toBe(true);
    expect(commands.some((entry) => entry.command === 4)).toBe(true);

    const record = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.getRecord() ?? [];
    });
    // Slot 1 name is now "Race" in UTF-16BE.
    expect(record.slice(16, 24)).toEqual([0x00, 0x52, 0x00, 0x61, 0x00, 0x63, 0x00, 0x65]);
    await expect(page.getByText(/^write · ok/)).toBeVisible();
  });

  test('restores the saved backup after a failed read-back verification', async ({ page }) => {
    await connectUltimate2(page, { corruptOnCommit: true });
    const { backup } = await downloadAndReverifyBackup(page);

    await page.getByLabel('Slot 1 profile name').fill('Oops');
    await page.getByRole('button', { name: 'Prepare write' }).click();
    await page.getByRole('button', { name: 'Continue to confirmation' }).click();
    await fillConfirmDialog(page, 'Write to controller');

    await expect(page.getByRole('alert')).toContainText('Restore the backup');
    await expect(page.getByRole('button', { name: 'Restore backup' })).toBeVisible();

    await page.getByRole('button', { name: 'Restore backup' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Confirm restore from backup' })).toBeVisible();
    await fillConfirmDialog(page, 'Restore backup');

    await expect(
      page.getByText('Restore verified. The controller record matches the saved backup.'),
    ).toBeVisible();
    await expect(page.getByText(/^restore · ok/)).toBeVisible();

    const record = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.getRecord() ?? [];
    });
    const expected = Array.from(Buffer.from(backup.sections[0].data, 'base64'));
    expect(record).toEqual(expected);
  });
});
