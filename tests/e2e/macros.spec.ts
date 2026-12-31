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

function pressAButtons(): number[] {
  return Array.from({ length: 17 }, (_, index) => (index === 0 ? 1 : 0));
}

test.describe('Visual macro timeline and timing trainer', () => {
  test('creates, edits, validates, saves, trains, reloads, and previews the v2 payload', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-12-31T12:00:00.000Z') });
    await installMockGamepad(page);
    await page.goto('/#/macros');
    await page.clock.pauseAt(new Date('2026-12-31T12:00:05.000Z'));

    await expect(page.getByRole('heading', { name: 'Macros', level: 1 })).toBeVisible();
    await expect(
      page.getByText('Preview only. Not written to your controller. Onboard writes are planned for v2.0.0.'),
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'New macro' }).click();
    await expect(page.locator('[data-macro-name="New macro"]')).toBeVisible();

    await page.getByRole('button', { name: 'Rename New macro' }).click();
    await page.getByLabel('Macro name').fill('Combo A');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.locator('[data-macro-name="Combo A"]')).toBeVisible();

    const timelinePanel = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Macro timeline' }) });
    const addPanel = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Add step' }) });
    const trainerPanel = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Combo Timing Trainer' }) });
    const payloadPanel = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'V2 payload preview' }) });

    await expect(timelinePanel.getByLabel('Loop count (1–99)')).toBeDisabled();
    await timelinePanel.getByLabel('Duration frames (1–3600)').fill('120');
    await expect(timelinePanel.getByLabel('Duration ms (snapped)')).toHaveValue('2000');

    // Add one button A step at frame 30 (500 ms) for 30 frames (500 ms).
    await addPanel.getByLabel('Start frame').fill('30');
    await addPanel.getByLabel('Duration frames').fill('30');
    await addPanel.getByRole('button', { name: 'Add step' }).click();
    await expect(page.locator('[data-step-index="0"]')).toBeVisible();
    await expect(page.locator('[data-step-index="0"]')).toHaveAttribute(
      'data-step-target',
      'button:a',
    );

    // Same target at the same time is rejected and keeps the last valid profile.
    await addPanel.getByRole('button', { name: 'Add step' }).click();
    await expect(page.locator('[data-macro-error]')).toContainText('overlaps');
    await expect(page.locator('[data-step-index]')).toHaveCount(1);

    // Select the block and edit its duration in the inspector to 45 frames (750 ms).
    await page.locator('[data-step-index="0"]').click();
    const inspector = page.locator('[data-step-inspector]');
    await expect(inspector.getByRole('button', { name: 'Duplicate step' })).toBeVisible();
    await inspector.getByLabel('Duration frames', { exact: true }).fill('45');
    await expect(page.locator('[data-macro-error]')).toHaveCount(0);
    await expect(page.locator('[data-step-index="0"]')).toHaveAttribute(
      'aria-label',
      /frames 30 to 75/,
    );

    // Preview controls are visual only.
    await timelinePanel.getByRole('button', { name: 'Play preview' }).click();
    await expect(timelinePanel.getByText('Preview pass 1 of 1.')).toBeVisible();
    await timelinePanel.getByRole('button', { name: 'Stop', exact: true }).click();
    await timelinePanel.getByRole('button', { name: 'Reset playhead' }).click();

    // Payload preview is read-only and matches the edited profile.
    await expect(
      payloadPanel.getByText(
        'Preview only. Not written to your controller. Onboard writes are planned for v2.0.0.',
      ),
    ).toBeVisible();
    await expect(payloadPanel.locator('[data-payload-preview]')).toContainText(
      '"format": "open2c-macro"',
    );
    await expect(payloadPanel.locator('[data-payload-preview]')).toContainText(
      '"durationFrames": 120',
    );
    await expect(payloadPanel.locator('[data-payload-preview]')).toContainText(
      '"durationFrames": 45',
    );

    // Trainer needs a connected gamepad.
    await expect(trainerPanel.getByRole('button', { name: 'Start trainer' })).toBeDisabled();
    await setGamepad(page, { connected: true, axes: [0, 0, 0, 0], triggers: [0, 0] });
    await page.clock.runFor(50);
    await expect(trainerPanel.getByRole('button', { name: 'Start trainer' })).toBeEnabled();

    await trainerPanel.getByRole('button', { name: 'Start trainer' }).click();
    await page.clock.runFor(480);
    await setGamepad(page, { buttons: pressAButtons(), triggers: [0, 0] });
    await page.clock.runFor(50);
    await page.clock.runFor(730);
    await setGamepad(page, { buttons: [], triggers: [0, 0] });
    await page.clock.runFor(50);
    await page.clock.runFor(800);

    await expect(trainerPanel.locator('[data-trainer-score]')).toBeVisible({ timeout: 5000 });
    await expect(trainerPanel.locator('[data-trainer-grade]')).toHaveText(/^[SABCD]$/);
    await expect(trainerPanel.locator('[data-trainer-accuracy]')).toHaveText('100%');
    await expect(trainerPanel.locator('[data-trainer-step]')).toHaveCount(1);
    await expect(trainerPanel.locator('[data-trainer-attempt]')).toHaveCount(1);
    const scoreText = await trainerPanel.locator('[data-trainer-score]').textContent();
    expect(Number(scoreText)).toBeGreaterThanOrEqual(50);
    expect(Number(scoreText)).toBeLessThanOrEqual(100);

    // Reload keeps the macro in IndexedDB.
    await page.clock.resume();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Macros', level: 1 })).toBeVisible();
    await expect(page.locator('[data-macro-name="Combo A"]')).toBeVisible();
    await expect(page.locator('[data-step-index="0"]')).toBeVisible();
    await expect(page.locator('[data-payload-preview]')).toContainText('"startFrame": 30');
    await expect(page.locator('[data-payload-preview]')).toContainText('"durationFrames": 45');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download payload JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('open2c-macro-payload-combo-a.json');
    const payload = JSON.parse(await readDownloadText(download));
    expect(payload).toMatchObject({
      format: 'open2c-macro',
      version: 1,
      fps: 60,
      durationFrames: 120,
      durationMs: 2000,
      loopMode: 'once',
      loopCount: 1,
      steps: [{ kind: 'button', button: 'a', startFrame: 30, durationFrames: 45 }],
    });
  });
});
