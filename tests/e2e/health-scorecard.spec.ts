import { expect, test, type Page } from '@playwright/test';
import {
  installMockGamepad,
  readDownloadText,
  type MockGamepadHandle,
} from './helpers';

async function setGamepad(page: Page, state: Partial<Parameters<MockGamepadHandle['set']>[0]>) {
  await page.evaluate((next) => {
    const handle = (window as unknown as { __open2cMockGamepad?: MockGamepadHandle })
      .__open2cMockGamepad;
    handle?.set(next);
  }, state);
}

async function driveDeadzoneSweep(page: Page) {
  const directions: Array<[number, number]> = [
    [0.15, 0],
    [-0.15, 0],
    [0, 0.15],
    [0, -0.15],
  ];
  for (const [x, y] of directions) {
    await setGamepad(page, { axes: [0, 0, 0, 0], triggers: [0, 0] });
    await page.clock.runFor(100);
    await setGamepad(page, { axes: [x, y, x, y], triggers: [0, 0] });
    await page.clock.runFor(300);
  }
}

async function driveOuterRing(page: Page) {
  for (let index = 0; index < 40; index += 1) {
    const angle = (index / 40) * Math.PI * 2;
    const x = Math.cos(angle) * 0.9;
    const y = Math.sin(angle) * 0.9;
    await setGamepad(page, { axes: [x, y, x, y], triggers: [0, 0] });
    await page.clock.runFor(100);
  }
}

test.describe('Health scorecard', () => {
  test('waits for a gamepad, runs the guided 15-second check, grades, and downloads JSON', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-12-31T12:00:00.000Z') });
    await installMockGamepad(page, { id: 'Generic USB Gamepad (STANDARD GAMEPAD)' });
    await page.goto('/#/diagnostics');
    await page.clock.pauseAt(new Date('2026-12-31T12:00:05.000Z'));

    await page.getByRole('tab', { name: 'Health scorecard' }).click();
    const panel = page.locator('[role="tabpanel"][data-state="active"]');
    await expect(
      panel.getByRole('heading', { name: 'Guided 15-second health check' }),
    ).toBeVisible();
    await expect(panel.getByText(/No gamepad detected/)).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Start check' })).toBeDisabled();

    await setGamepad(page, { connected: true, axes: [0, 0, 0, 0], triggers: [0, 0], buttons: [] });
    await page.clock.runFor(100);
    await expect(panel.getByRole('button', { name: 'Start check' })).toBeEnabled();

    await panel.getByRole('button', { name: 'Start check' }).click();

    // 0–2.5 s rest phase.
    await page.clock.runFor(2500);
    // 2.5–8.5 s deadzone sweep.
    await driveDeadzoneSweep(page);
    await page.clock.runFor(4400);
    // 8.5–12.5 s outer ring.
    await driveOuterRing(page);
    // 12.5–15 s triggers at rest, then finish.
    await setGamepad(page, { axes: [0, 0, 0, 0], triggers: [0, 0], buttons: [] });
    await page.clock.runFor(2700);

    await expect(panel.locator('[data-health-score]')).toHaveText('100', { timeout: 5000 });
    await expect(panel.locator('[data-health-grade]')).toContainText('Grade A');
    await expect(panel.locator('[data-health-grade]')).toContainText('Excellent');
    await expect(panel.locator('[data-health-partial]')).toHaveCount(0);
    await expect(
      panel.getByText('App-only estimate. This does not change your controller.').first(),
    ).toBeVisible();

    for (const id of ['drift', 'deadzone', 'circularity', 'trigger-noise']) {
      const metric = panel.locator(`[data-health-metric="${id}"]`);
      await expect(metric).toHaveAttribute('data-health-status', 'measured');
      await expect(metric).toContainText('Measured');
    }

    const restPlot = panel.getByRole('img', { name: /Stick rest samples\./ });
    await expect(restPlot).toBeVisible();
    const outerPlot = panel.getByRole('img', { name: /Outer-ring samples\./ });
    await expect(outerPlot).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Download report JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^open2c-health-.*\.json$/);
    const report = JSON.parse(await readDownloadText(download));
    expect(report).toMatchObject({
      format: 'open2c-health',
      version: 1,
      overall: {
        score: 100,
        grade: 'A',
        gradeLabel: 'Excellent',
        incomplete: false,
        partial: false,
      },
      controller: { name: 'Generic USB Gamepad' },
      driverId: 'universal-gamepad',
      capabilityTier: 'universal-gamepad',
    });
    expect(report.metrics).toHaveLength(4);
    expect(report.notes).toContain('App-only estimate. This does not change your controller.');
  });

  test('stops early with partial results and resets cleanly', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-31T12:00:00.000Z') });
    await installMockGamepad(page);
    await page.goto('/#/diagnostics');
    await page.clock.pauseAt(new Date('2026-12-31T12:00:05.000Z'));
    await page.getByRole('tab', { name: 'Health scorecard' }).click();
    const panel = page.locator('[role="tabpanel"][data-state="active"]');

    await setGamepad(page, { connected: true, axes: [0, 0, 0, 0], triggers: [0, 0], buttons: [] });
    await page.clock.runFor(100);
    await panel.getByRole('button', { name: 'Start check' }).click();
    await page.clock.runFor(1200);
    await panel.getByRole('button', { name: 'Stop' }).click();

    await expect(panel.locator('[data-health-partial]')).toBeVisible();
    await expect(panel.locator('[data-health-score]')).toHaveText('Incomplete — no grade');
    await expect(panel.locator('[data-health-metric="drift"]')).toHaveAttribute(
      'data-health-status',
      'measured',
    );
    await expect(panel.locator('[data-health-metric="deadzone"]')).toHaveAttribute(
      'data-health-status',
      'not-measured',
    );
    await expect(panel.locator('[data-health-metric="circularity"]')).toHaveAttribute(
      'data-health-status',
      'not-measured',
    );
    await expect(panel.locator('[data-health-metric="trigger-noise"]')).toHaveAttribute(
      'data-health-status',
      'not-measured',
    );

    await panel.getByRole('button', { name: 'Reset' }).click();
    await expect(panel.locator('[data-health-score]')).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Start check' })).toBeEnabled();
  });
});
