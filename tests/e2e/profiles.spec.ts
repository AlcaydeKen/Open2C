import { expect, test, type Page } from '@playwright/test';
import { installMockGamepad, type MockGamepadHandle } from './helpers';

async function setGamepad(page: Page, state: Partial<Parameters<MockGamepadHandle['set']>[0]>) {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

test.describe('Local profiles in IndexedDB', () => {
  test('seeds defaults, creates, renames, applies, deletes, resets, and persists', async ({
    page,
  }) => {
    await installMockGamepad(page);
    await page.goto('/#/profiles');

    await expect(page.getByRole('heading', { name: 'Local profiles' })).toBeVisible();
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);
    await expect(page.locator('[data-profile-name="Linear"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="Hair-trigger"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="Progressive"]')).toBeVisible();

    await page.getByLabel('Profile name').fill('My custom');
    await page.getByLabel('Base curve').selectOption('custom');
    await page.getByRole('button', { name: 'Create profile' }).click();
    await expect(page.locator('[data-profile-name="My custom"]')).toContainText('Custom');
    await expect(page.locator('[data-profile-name]')).toHaveCount(4);

    await page.reload();
    await expect(page.locator('[data-profile-name="My custom"]')).toBeVisible();
    await expect(page.locator('[data-profile-name]')).toHaveCount(4);

    await page.getByRole('button', { name: 'Rename profile My custom' }).click();
    await page.getByLabel('New name for My custom').fill('Renamed curve');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('[data-profile-name="Renamed curve"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="My custom"]')).toHaveCount(0);

    await setGamepad(page, { connected: true, triggers: [0.5, 0.5], axes: [0, 0, 0, 0] });
    await page.getByRole('button', { name: 'Apply profile Progressive' }).click();
    await expect(page.locator('[data-profile-name="Progressive"]')).toContainText('Active');
    await expect(page.getByRole('button', { name: 'Apply profile Progressive' })).toBeDisabled();

    await page.getByRole('link', { name: 'Trigger curves', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Progressive' })).toBeChecked();
    await expect(page.locator('[data-active-profile]')).toHaveText('Progressive');
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('25%');

    await page.getByRole('link', { name: 'Profiles', exact: true }).click();
    await page.getByRole('button', { name: 'Delete profile Progressive' }).click();
    await expect(page.locator('[data-profile-name="Progressive"]')).toHaveCount(0);
    await expect(page.getByText('Active', { exact: true })).toHaveCount(0);

    await page.getByRole('link', { name: 'Trigger curves', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Linear' })).toBeChecked();
    await expect(page.locator('[data-active-profile]')).toHaveText('None');
    await page.getByRole('link', { name: 'Profiles', exact: true }).click();

    await page.getByRole('button', { name: 'Delete profile Renamed curve' }).click();
    await expect(page.locator('[data-profile-name="Renamed curve"]')).toHaveCount(0);

    await page.getByLabel('Profile name').fill('Extra');
    await page.getByRole('button', { name: 'Create profile' }).click();
    await expect(page.locator('[data-profile-name="Extra"]')).toBeVisible();
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);

    await page.getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(
      page.getByText('Replace all local profiles with the 3 defaults?'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Confirm reset' }).click();
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);
    await expect(page.locator('[data-profile-name="Extra"]')).toHaveCount(0);
    await expect(page.locator('[data-profile-name="Linear"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="Hair-trigger"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="Progressive"]')).toBeVisible();

    await page.reload();
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);
    await expect(page.locator('[data-profile-name="Extra"]')).toHaveCount(0);
  });

  test('shows a clear message when IndexedDB is unavailable and keeps curves usable', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
    });
    await page.goto('/#/profiles');

    await expect(page.getByRole('alert')).toContainText('IndexedDB');

    await page.getByRole('link', { name: 'Trigger curves', exact: true }).click();
    await expect(page.getByRole('img', { name: /Trigger curve chart/ })).toBeVisible();
    await page.getByRole('radio', { name: 'Progressive' }).check();
    await expect(page.getByRole('radio', { name: 'Progressive' })).toBeChecked();
  });
});
