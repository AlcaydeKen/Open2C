import { expect, test } from '@playwright/test';
import { installMockHid, type MockHidHandle } from './helpers';

test.describe('Ultimate 2C opt-in unlock and recovery', () => {
  test('blocks the unlock workflow without a verified stock backup and sends no writes', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'grant' });
    await page.goto('/#/connection');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText('v1.09', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Onboard writer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Onboard writer', level: 1 })).toBeVisible();
    await expect(page.getByText('Onboard Read/Write locked')).toBeVisible();
    await expect(page.getByText(/Stock Ultimate 2C v1\.09 is read-only/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download full backup' })).toHaveCount(0);

    await expect(page.getByText('8BitDo Ultimate 2C unlock workflow (opt-in)')).toBeVisible();
    await expect(
      page.getByText('This is an advanced, opt-in flow separate from normal read-only use.'),
    ).toBeVisible();
    await expect(page.getByText('No backup means no unlock.')).toBeVisible();
    await expect(page.getByText('Custom firmware voids your warranty and can brick the controller.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Step 2 — Stock backup' })).toBeVisible();
    await expect(page.getByText(/stock backup is unavailable/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Step 4 — Post-unlock verification' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bootloader recovery' })).toBeVisible();
    await expect(page.getByText(/Restore stock firmware action is unavailable/)).toBeVisible();

    const sent = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return (handle?.device.sentReports ?? []).map((report) => ({
        reportId: report.reportId,
        prefix: report.bytes.slice(0, 3),
      }));
    });
    expect(sent).toEqual([
      { reportId: 0x81, prefix: [0x05, 0x00, 0x21] },
      { reportId: 0x81, prefix: [0x05, 0xc1, 0x00] },
    ]);
  });

  test('Prepare onboard write stays disabled on Macros and Trigger curves for stock firmware', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'grant' });
    await page.goto('/#/connection');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText('v1.09', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Macros', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Prepare onboard write' })).toBeDisabled();
    await expect(page.getByText(/Stock v1\.09 stays read-only/)).toBeVisible();

    await page.getByRole('link', { name: 'Trigger curves', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Prepare onboard write' })).toBeDisabled();
  });

  test('Support page exposes bootloader recovery guidance', async ({ page }) => {
    await page.goto('/#/support');
    await page.getByRole('tab', { name: 'Onboard & recovery' }).click();
    await expect(page.getByText(/Bootloader mode \(2dc8:3208, usage page 0x008C\) blocks normal writes/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Onboard writer' }).last()).toBeVisible();
  });
});
