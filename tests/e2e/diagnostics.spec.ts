import { expect, test, type Page } from '@playwright/test';
import { installMockGamepad, type MockGamepadHandle } from './helpers';

async function setGamepad(page: Page, state: Partial<Parameters<MockGamepadHandle['set']>[0]>) {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

test.describe('Diagnostics analyzers with mock Gamepad API', () => {
  test('shows the empty state, records a circular stick trace, and clears it', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/diagnostics');

    const panel = page.locator('[role="tabpanel"][data-state="active"]');
    await expect(panel.getByRole('heading', { name: 'No gamepad detected' })).toBeVisible();

    await setGamepad(page, { connected: true, axes: [0.9, 0, 0, 0] });

    await expect(panel.getByRole('button', { name: 'Start' })).toBeVisible();
    await expect(panel.locator('[data-stat="circularity-error"]')).toHaveText('—');
    await expect(panel.getByText('Move the stick around the outer edge to measure.')).toBeVisible();

    await panel.getByRole('button', { name: 'Start' }).click();

    await page.evaluate(async () => {
      const handle = (
        window as unknown as {
          __open2cMockGamepad?: { set: (next: { axes: number[] }) => void };
        }
      ).__open2cMockGamepad;
      if (!handle) {
        throw new Error('Mock gamepad is not installed.');
      }
      for (let index = 0; index < 36; index += 1) {
        const angle = ((index + 0.5) / 36) * Math.PI * 2;
        handle.set({ axes: [Math.cos(angle) * 0.9, Math.sin(angle) * 0.9, 0, 0] });
        await new Promise((resolve) => setTimeout(resolve, 24));
      }
    });

    await panel.getByRole('button', { name: 'Pause' }).click();

    await expect(panel.locator('[data-stat="circularity-error"]')).toHaveText(/^\d+\.\d%$/);
    await expect(panel.locator('[data-stat="min-reach"]')).toHaveText('0.900');
    await expect(panel.locator('[data-stat="max-reach"]')).toHaveText('0.900');
    await expect(panel.locator('[data-stat="sector-coverage"]')).toHaveText('12 / 12');
    await expect(panel.locator('[data-stat="edge-samples"]')).toHaveText(/^[1-9]\d*$/);
    await expect(
      panel.getByRole('img', {
        name: /Stick trajectory with \d+ recorded samples and 12 of 12 sectors covered\./,
      }),
    ).toBeVisible();
    await expect(
      panel.getByText('Move the stick around the outer edge to measure.'),
    ).toHaveCount(0);

    await panel.getByRole('radio', { name: 'Right stick' }).check();
    await expect(panel.locator('[data-stat="sample-count"]')).toHaveText('0');
    await expect(panel.locator('[data-stat="circularity-error"]')).toHaveText('—');

    await panel.getByRole('button', { name: 'Clear' }).click();
    await expect(panel.locator('[data-stat="circularity-error"]')).toHaveText('—');
    await expect(panel.locator('[data-stat="sector-coverage"]')).toHaveText('0 / 12');
    await expect(panel.locator('[data-stat="sample-count"]')).toHaveText('0');
    await expect(panel.getByText('Move the stick around the outer edge to measure.')).toBeVisible();

    await setGamepad(page, { connected: false });
    await expect(panel.getByRole('heading', { name: 'No gamepad detected' })).toBeVisible();
  });

  test('measures polling rate and intervals and clears the stats', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/diagnostics');
    await page.getByRole('tab', { name: 'Polling rate' }).click();

    const panel = page.locator('[role="tabpanel"][data-state="active"]');
    await expect(panel.getByRole('heading', { name: 'No gamepad detected' })).toBeVisible();

    await setGamepad(page, { connected: true, axes: [0, 0, 0, 0] });
    await expect(panel.locator('[data-stat="sample-rate"]')).toHaveText('Collecting samples...');
    await expect(panel.locator('[data-stat="mean-interval"]')).toHaveText('Collecting samples...');
    await expect(panel.getByText(/capped by your display refresh rate/)).toBeVisible();

    await panel.getByRole('button', { name: 'Start' }).click();
    await expect(panel.locator('[data-stat="sample-rate"]')).toHaveText(/^\d+\.\d Hz$/, {
      timeout: 5000,
    });
    await panel.getByRole('button', { name: 'Stop' }).click();

    await expect(panel.locator('[data-stat="sample-rate"]')).toHaveText(/^\d+\.\d Hz$/);
    await expect(panel.locator('[data-stat="mean-interval"]')).toHaveText(/^\d+\.\d{2} ms$/);
    await expect(panel.locator('[data-stat="min-interval"]')).toHaveText(/^\d+\.\d{2} ms$/);
    await expect(panel.locator('[data-stat="max-interval"]')).toHaveText(/^\d+\.\d{2} ms$/);
    await expect(panel.locator('[data-stat="interval-jitter"]')).toHaveText(/^\d+\.\d{2} ms$/);
    await expect(panel.locator('[data-stat="device-rate"]')).toHaveText(
      'Not reported by this browser',
    );

    await panel.getByRole('button', { name: 'Clear' }).click();
    await expect(panel.locator('[data-stat="sample-rate"]')).toHaveText('Collecting samples...');
    await expect(panel.locator('[data-stat="mean-interval"]')).toHaveText('Collecting samples...');

    await setGamepad(page, { connected: false });
    await expect(panel.getByRole('heading', { name: 'No gamepad detected' })).toBeVisible();
  });
});
