import { expect, test } from '@playwright/test';
import { installMockGamepad, setMockGamepad } from './helpers';

test.describe('Button remap visualizer', () => {
  test('shows identity preview with no active profile and disables the editor', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/remap');

    await expect(page.getByRole('heading', { name: 'Button remap', level: 1 })).toBeVisible();
    await expect(
      page.getByText(
        'App-only remap preview. Stock v1.09 firmware cannot be remapped from the browser.',
      ),
    ).toBeVisible();
    await expect(page.locator('[data-active-profile]')).toHaveText('None');
    await expect(page.getByLabel('Map A to')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Reset remap' })).toBeDisabled();
    await expect(page.getByText('Apply a profile on the Profiles page first')).toBeVisible();

    await setMockGamepad(page, { connected: true, buttons: [1], axes: [0, 0, 0, 0] });
    await expect(page.locator('[data-physical-button="a"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-output-button="a"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-remap-readout]')).toContainText('Physical A -> A');
  });

  test('edits remap, swaps conflicts, persists across reload, resets, and keeps other pages physical', async ({
    page,
  }) => {
    await installMockGamepad(page);
    await page.goto('/#/profiles');
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);
    await page.getByRole('button', { name: 'Apply profile Linear' }).click();
    await page.getByRole('link', { name: 'Button remap', exact: true }).click();
    await expect(page.locator('[data-active-profile]')).toHaveText('Linear');

    await page.getByLabel('Map A to').selectOption('b');
    await expect(page.getByLabel('Map A to')).toHaveValue('b');

    await setMockGamepad(page, { connected: true, buttons: [1], axes: [0, 0, 0, 0] });
    await expect(page.locator('[data-physical-button="a"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-physical-button="b"]')).toHaveAttribute(
      'data-active',
      'false',
    );
    await expect(page.locator('[data-output-button="b"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-output-button="a"]')).toHaveAttribute('data-active', 'false');
    await expect(page.locator('[data-remap-readout]')).toContainText('Physical A -> B');
    await expect(page.locator('[data-output-button="b"]')).toContainText('Mapped');

    await page.getByLabel('Map X to').selectOption('b');
    await expect(page.getByLabel('Map A to')).toHaveValue('x');
    await expect(page.getByLabel('Map X to')).toHaveValue('b');

    await setMockGamepad(page, { connected: true, buttons: [0, 0, 1], axes: [0, 0, 0, 0] });
    await expect(page.locator('[data-physical-button="x"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-output-button="b"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-remap-readout]')).toContainText('Physical X -> B');

    await page.getByLabel('Map X to').selectOption('x');
    await expect(page.getByLabel('Map X to')).toHaveValue('x');

    await page.getByLabel('Map A to').selectOption('x');
    await page.reload();
    await page.getByRole('link', { name: 'Profiles', exact: true }).click();
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);
    await page.getByRole('button', { name: 'Apply profile Linear' }).click();
    await page.getByRole('link', { name: 'Button remap', exact: true }).click();
    await expect(page.getByLabel('Map A to')).toHaveValue('x');

    await page.getByRole('button', { name: 'Reset remap' }).click();
    await expect(page.getByLabel('Map A to')).toHaveValue('a');
    await expect(page.getByRole('button', { name: 'Reset remap' })).toBeDisabled();

    await page.getByLabel('Map A to').selectOption('b');
    await setMockGamepad(page, { connected: true, buttons: [1], axes: [0, 0, 0, 0] });
    await expect(page.locator('[data-remap-readout]')).toContainText('Physical A -> B');

    await page.getByRole('link', { name: 'Input tester', exact: true }).click();
    await expect(page.getByRole('img', { name: 'A: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'B: released', exact: true })).toBeVisible();
  });
});
