import { expect, test, type Page } from '@playwright/test';
import {
  installMockGamepad,
  installMockHid,
  type MockGamepadHandle,
  type MockHidHandle,
} from './helpers';

async function setGamepad(page: Page, state: Partial<Parameters<MockGamepadHandle['set']>[0]>) {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

test.describe('Universal controller drivers', () => {
  test('shows the universal fallback driver and tier for a generic gamepad', async ({ page }) => {
    await installMockGamepad(page, {
      id: 'Generic USB Gamepad (STANDARD GAMEPAD Vendor: 1234 Product: 5678)',
      mapping: 'standard',
    });
    await page.goto('/#/diagnostics');

    await setGamepad(page, { connected: true, axes: [0, 0, 0, 0] });

    const stage = page.locator('aside').first();
    await expect(stage.locator('[data-driver-id="universal-gamepad"]')).toBeVisible();
    await expect(stage.locator('[data-capability-tier="universal-gamepad"]')).toHaveText(
      'Universal Gamepad Fallback',
    );
    await expect(stage.getByText('Generic USB Gamepad', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Connection', exact: true }).click();
    await expect(page).toHaveURL(/#\/connection$/);
    await expect(page.locator('[data-connection-driver="universal-gamepad"]')).toBeVisible();
    await expect(page.locator('[data-connection-tier="universal-gamepad"]')).toHaveText(
      'Universal Gamepad Fallback',
    );
    await expect(page.locator('[data-device-driver="universal-gamepad"]')).toBeVisible();
    await expect(
      page.getByText('Read-only in v1.2. Onboard writes are planned for v2.0.0.'),
    ).toBeVisible();
  });

  test('connects a generic HID gamepad without opening it or sending probes', async ({ page }) => {
    await installMockHid(page, { request: 'grant', profile: 'generic' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();

    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.locator('[data-device-driver="universal-gamepad"]')).toHaveText(
      'Universal Gamepad',
    );
    await expect(page.locator('[data-device-tier="universal-gamepad"]')).toHaveText(
      'Universal Gamepad Fallback',
    );
    await expect(
      page.getByText(
        'This controller uses the Universal Gamepad driver. Open2C opens no HID session and sends no probes to it. Live input comes from the Gamepad API.',
      ),
    ).toBeVisible();
    await expect(page.getByText('Reply received')).toHaveCount(0);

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
