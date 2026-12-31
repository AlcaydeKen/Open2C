import { expect, test } from '@playwright/test';
import { installMockHid, type MockHidHandle } from './helpers';

test.describe('Controller explorer and device switcher', () => {
  test('explores the catalog without hardware, filters, and inspects details', async ({ page }) => {
    await page.goto('/#/controllers');

    await expect(page.getByRole('heading', { name: 'Controllers', level: 1 })).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.locator('[data-catalog-driver="8bitdo-u2c"]')).toBeVisible();
    await expect(main.locator('[data-catalog-driver="sony-dualsense"]')).toBeVisible();
    await expect(main.locator('[data-catalog-driver="8bitdo-u2-wireless"]')).toBeVisible();
    await expect(main.locator('[data-catalog-driver="universal-gamepad"]')).toBeVisible();
    await expect(page.getByText('Catalog data only. No network calls and no hardware required.')).toBeVisible();

    await page.getByLabel('Search controllers').fill('DualSense');
    await expect(main.locator('button[data-catalog-driver="sony-dualsense"]')).toBeVisible();
    await expect(main.locator('button[data-catalog-driver="8bitdo-u2c"]')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Capabilities' }).click();
    await expect(page.getByText('Battery percent and charging state')).toBeVisible();
    await expect(page.getByText('Lightbar RGB')).toBeVisible();

    await page.getByRole('tab', { name: 'Safety' }).click();
    await expect(
      page.getByText('Guarded writes need a verified driver, a saved and re-verified backup'),
    ).toBeVisible();

    await page.getByLabel('Search controllers').fill('');
    await page.getByRole('radio', { name: 'Universal Gamepad Fallback' }).check();
    await expect(main.locator('button[data-catalog-driver="universal-gamepad"]')).toBeVisible();
    await expect(main.locator('button[data-catalog-driver="sony-dualsense"]')).toHaveCount(0);
  });

  test('Connect from the explorer calls the existing connect flow', async ({ page }) => {
    await installMockHid(page, { request: 'grant', profile: 'dualsense' });
    await page.goto('/#/controllers');

    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(
      page.getByRole('main').locator('[data-catalog-driver="sony-dualsense"]'),
    ).toContainText('Connected');
    const calls = await page.evaluate(
      () => (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.adapter.requestCalls,
    );
    expect(calls).toBe(1);
  });

  test('Device Switcher lists the catalog and previews without faking a connection', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'deny' });
    await page.goto('/#/connection');

    const stage = page.locator('aside').first();
    await expect(stage.getByText('8BitDo Ultimate 2C').first()).toBeVisible();
    await stage.locator('summary').click();
    await stage.locator('[data-catalog-driver="sony-dualsense"]').click();
    await expect(stage.getByText('Sony DualSense').first()).toBeVisible();
    await expect(stage.getByText('Preview')).toBeVisible();
    await expect(page.getByText('No controller selected.', { exact: true })).toBeVisible();

    const state = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return {
        opened: handle?.device.opened ?? true,
        sentReports: handle?.device.sentReports.length ?? -1,
      };
    });
    expect(state).toEqual({ opened: false, sentReports: 0 });
  });
});
