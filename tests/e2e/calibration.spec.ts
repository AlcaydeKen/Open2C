import { expect, test } from '@playwright/test';
import { installMockGamepad, setMockGamepad } from './helpers';

test.describe('Guided calibration', () => {
  test('shows the no-gamepad state and disables Start calibration', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/calibration');

    await expect(page.getByRole('heading', { name: 'Calibration', level: 1 })).toBeVisible();
    await expect(
      page.getByText('App-only measurement. Does not change the controller.'),
    ).toBeVisible();
    await expect(page.getByRole('status')).toContainText('No gamepad detected');
    await expect(page.getByRole('button', { name: 'Start calibration' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  });

  test('runs the timed steps, computes results, and clears results on leave', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/calibration');
    await setMockGamepad(page, {
      connected: true,
      axes: [0.04, 0, 0, -0.05],
      triggers: [0.04, 0.06],
    });
    await expect(page.getByRole('button', { name: 'Start calibration' })).toBeEnabled();
    await page.getByRole('button', { name: 'Start calibration' }).click();

    await expect(page.locator('[data-calibration-phase="stick-rest"]')).toBeVisible();
    await expect(page.locator('[data-calibration-phase="stick-rest"]')).toContainText(
      'Step 1 of 3: Stick rest',
    );

    await expect(page.locator('[data-calibration-phase="stick-bounds"]')).toBeVisible({
      timeout: 4000,
    });
    await expect(page.locator('[data-calibration-phase="stick-bounds"]')).toContainText(
      'Step 2 of 3: Stick outer bounds',
    );
    await setMockGamepad(page, {
      connected: true,
      axes: [0.9, 0, 0, -0.8],
      triggers: [0.04, 0.06],
    });

    await expect(page.locator('[data-calibration-phase="trigger-rest"]')).toBeVisible({
      timeout: 5000,
    });
    await expect(page.locator('[data-calibration-phase="trigger-rest"]')).toContainText(
      'Step 3 of 3: Trigger rest and full pull',
    );

    await expect(page.locator('[data-calibration-phase="trigger-pull"]')).toBeVisible({
      timeout: 4000,
    });
    await setMockGamepad(page, {
      connected: true,
      axes: [0.9, 0, 0, -0.8],
      triggers: [0.97, 0.99],
    });

    await expect(page.getByRole('heading', { name: 'Calibration results' })).toBeVisible({
      timeout: 4000,
    });
    await expect(page.getByRole('status')).toContainText('Calibration complete');

    await expect(page.locator('[data-cal-result="left-center-x"]')).toHaveText('0.040');
    await expect(page.locator('[data-cal-result="left-center-y"]')).toHaveText('0.000');
    await expect(page.locator('[data-cal-result="left-deadzone"]')).toHaveText('0.040');
    await expect(page.locator('[data-cal-result="left-max-x"]')).toHaveText('0.900');
    await expect(page.locator('[data-cal-result="left-max-reach"]')).toHaveText('0.900');
    await expect(page.locator('[data-cal-result="right-center-y"]')).toHaveText('-0.050');
    await expect(page.locator('[data-cal-result="right-deadzone"]')).toHaveText('0.050');
    await expect(page.locator('[data-cal-result="right-min-y"]')).toHaveText('-0.800');
    await expect(page.locator('[data-cal-result="right-max-reach"]')).toHaveText('0.800');
    await expect(page.locator('[data-cal-result="l2-rest-max"]')).toHaveText('0.040');
    await expect(page.locator('[data-cal-result="l2-full-max"]')).toHaveText('0.970');
    await expect(page.locator('[data-cal-result="l2-min-deadzone"]')).toHaveText('0.040');
    await expect(page.locator('[data-cal-result="l2-shortfall"]')).toHaveText('0.030');
    await expect(page.locator('[data-cal-result="r2-rest-max"]')).toHaveText('0.060');
    await expect(page.locator('[data-cal-result="r2-full-max"]')).toHaveText('0.990');
    await expect(page.locator('[data-cal-result="r2-shortfall"]')).toHaveText('0.010');

    await page.getByRole('link', { name: 'Input tester', exact: true }).click();
    await page.getByRole('link', { name: 'Calibration', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start calibration' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Calibration results' })).toHaveCount(0);
  });

  test('cancels a run and discards partial results on disconnect', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/calibration');
    await setMockGamepad(page, { connected: true, axes: [0, 0, 0, 0] });
    await page.getByRole('button', { name: 'Start calibration' }).click();
    await expect(page.locator('[data-calibration-phase="stick-rest"]')).toBeVisible();

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Start calibration' })).toBeEnabled();
    await expect(page.locator('[data-calibration-phase]')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Calibration results' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Start calibration' }).click();
    await expect(page.locator('[data-calibration-phase="stick-rest"]')).toBeVisible();
    await setMockGamepad(page, { connected: false });
    await expect(page.getByRole('status')).toContainText('No gamepad detected');
    await expect(page.getByRole('button', { name: 'Start calibration' })).toBeDisabled();
    await expect(page.getByRole('heading', { name: 'Calibration results' })).toHaveCount(0);
  });
});
