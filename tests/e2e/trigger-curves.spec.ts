import { expect, test, type Page } from '@playwright/test';
import { installMockGamepad, type MockGamepadHandle } from './helpers';

async function setGamepad(page: Page, state: Partial<Parameters<MockGamepadHandle['set']>[0]>) {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

test.describe('Trigger curve visualizer with mock Gamepad API', () => {
  test('maps live L2/R2 through presets, custom points, and reset to Linear', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/curves');

    await expect(page.getByRole('heading', { name: 'Trigger curves', level: 1 })).toBeVisible();
    await expect(
      page.getByText('App-only curve. Does not change the controller.'),
    ).toBeVisible();
    await expect(page.getByText(/No gamepad detected/)).toBeVisible();
    await expect(page.getByRole('img', { name: /Trigger curve chart: Linear/ })).toBeVisible();
    await expect(page.locator('[data-readout="l2-raw"]')).toHaveText('0%');
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('0%');
    await expect(page.locator('[data-readout="r2-raw"]')).toHaveText('0%');
    await expect(page.locator('[data-readout="r2-output"]')).toHaveText('0%');
    await expect(page.locator('[data-active-profile]')).toHaveText('None');

    await setGamepad(page, { connected: true, triggers: [0.25, 0.64], axes: [0, 0, 0, 0] });
    await expect(page.locator('[data-readout="l2-raw"]')).toHaveText('25%');
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('25%');
    await expect(page.locator('[data-readout="r2-raw"]')).toHaveText('64%');
    await expect(page.locator('[data-readout="r2-output"]')).toHaveText('64%');
    await expect(page.getByText(/No gamepad detected/)).toHaveCount(0);

    await page.getByRole('radio', { name: 'Aggressive / hair-trigger' }).check();
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('50%');
    await expect(page.locator('[data-readout="r2-output"]')).toHaveText('80%');
    await expect(
      page.getByRole('img', { name: /Trigger curve chart: Aggressive \/ hair-trigger/ }),
    ).toBeVisible();

    await page.getByRole('radio', { name: 'Progressive' }).check();
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('6%');
    await expect(page.locator('[data-readout="r2-output"]')).toHaveText('41%');

    await page.getByRole('radio', { name: 'Custom' }).check();
    await expect(page.getByLabel('Point 1 X')).toBeDisabled();
    await expect(page.getByLabel('Point 1 Y')).toBeDisabled();
    await expect(page.getByLabel('Point 3 X')).toBeDisabled();
    await expect(page.getByLabel('Point 2 X')).toHaveValue('0.5');
    await expect(page.getByLabel('Point 2 Y')).toHaveValue('0.5');

    await page.getByLabel('Point 2 Y').fill('0.75');
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('38%');
    await expect(page.locator('[data-readout="r2-output"]')).toHaveText('82%');

    await page.getByLabel('Point 2 Y').fill('2');
    await expect(page.getByRole('alert')).toContainText(
      'Y must be a number between 0 and 1.',
    );
    await expect(page.getByLabel('Point 2 Y')).toHaveValue('0.75');

    await page.getByRole('button', { name: 'Add point' }).click();
    await expect(page.getByLabel(/^Point \d+ X$/)).toHaveCount(4);
    await expect(page.getByLabel('Point 2 X')).toHaveValue('0.25');
    await expect(page.getByLabel('Point 2 Y')).toHaveValue('0.375');
    await page.getByRole('button', { name: 'Remove point 2' }).click();
    await expect(page.getByLabel(/^Point \d+ X$/)).toHaveCount(3);
    await expect(page.getByLabel('Point 2 X')).toHaveValue('0.5');

    await page.getByRole('button', { name: 'Reset curve to Linear' }).click();
    await expect(page.getByRole('radio', { name: 'Linear' })).toBeChecked();
    await expect(page.locator('[data-readout="l2-output"]')).toHaveText('25%');
    await expect(page.locator('[data-readout="r2-output"]')).toHaveText('64%');
    await expect(page.getByLabel(/^Point \d+ X$/)).toHaveCount(0);
    await expect(page.getByRole('img', { name: /Trigger curve chart: Linear/ })).toBeVisible();
  });
});
