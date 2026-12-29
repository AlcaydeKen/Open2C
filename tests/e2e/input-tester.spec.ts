import { expect, test, type Page } from '@playwright/test';
import { installMockGamepad, type MockGamepadHandle } from './helpers';

async function setGamepad(page: Page, state: Partial<Parameters<MockGamepadHandle['set']>[0]>) {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

test.describe('Input tester with mock Gamepad API', () => {
  test('shows an empty state without a gamepad and then live input', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/tester');

    await expect(page.getByRole('heading', { name: 'No gamepad detected' })).toBeVisible();

    await setGamepad(page, {
      connected: true,
      buttons: [1, 0, 0, 1, 0, 0, 0.6, 0.25, 0, 1, 0, 0, 1],
      axes: [0.5, -0.5, 0, 1],
    });

    await expect(page.getByRole('img', { name: 'A: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'B: released', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Y: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Start: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Guide: released', exact: true })).toBeVisible();

    await expect(page.getByRole('img', { name: 'Up: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Down: released', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Left: released', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Right: released', exact: true })).toBeVisible();

    await expect(page.getByRole('img', { name: 'Left stick: X 0.50, Y -0.50', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Right stick: X 0.00, Y 1.00', exact: true })).toBeVisible();

    await expect(page.getByRole('progressbar', { name: 'L2 trigger' })).toHaveAttribute(
      'aria-valuenow',
      '60',
    );
    await expect(page.getByRole('progressbar', { name: 'R2 trigger' })).toHaveAttribute(
      'aria-valuenow',
      '25',
    );

    await setGamepad(page, { connected: false });

    await expect(page.getByRole('heading', { name: 'No gamepad detected' })).toBeVisible();
  });

  test('updates trigger bars and buttons when input changes', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/tester');

    await setGamepad(page, {
      connected: true,
      buttons: [0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1],
      axes: [-1, 1, 1, -1],
    });

    await expect(page.getByRole('img', { name: 'B: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'LB: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Left: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Right: pressed', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Left stick: X -1.00, Y 1.00', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Right stick: X 1.00, Y -1.00', exact: true })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'L2 trigger' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    await expect(page.getByRole('progressbar', { name: 'R2 trigger' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
  });
});
