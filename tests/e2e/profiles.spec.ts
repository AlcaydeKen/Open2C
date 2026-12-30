import { expect, test, type Page } from '@playwright/test';
import { installMockGamepad, readDownloadText, type MockGamepadHandle } from './helpers';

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

test.describe('Profile JSON export and import', () => {
  const exportedAt = '2026-12-30T10:00:00.000Z';
  const freshId = '12345678-1234-4123-8123-123456789abc';

  test('exports profiles, imports valid files with collision handling, and rejects bad files', async ({
    page,
  }) => {
    await installMockGamepad(page);
    await page.goto('/#/profiles');
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export profiles' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('open2c-profiles.json');
    const exported = JSON.parse(await readDownloadText(download));
    expect(exported.format).toBe('open2c-profiles');
    expect(exported.version).toBe(1);
    expect(new Date(exported.exportedAt).toISOString()).toBe(exported.exportedAt);
    expect(exported.profiles).toHaveLength(3);
    expect(
      exported.profiles.map((profile: { name: string }) => profile.name).sort(),
    ).toEqual(['Hair-trigger', 'Linear', 'Progressive']);
    await expect(page.getByRole('status')).toContainText('Exported 3 profiles.');

    await page.getByRole('button', { name: 'Apply profile Hair-trigger' }).click();
    await expect(page.locator('[data-profile-name="Hair-trigger"]')).toContainText('Active');

    const colliding = { ...exported.profiles[0], name: 'Collision import' };
    const fresh = {
      id: freshId,
      name: 'Fresh import',
      curve: {
        kind: 'custom',
        points: [
          { x: 0, y: 0 },
          { x: 0.5, y: 0.5 },
          { x: 1, y: 1 },
        ],
      },
      remap: [{ from: 'a', to: 'b' }],
      createdAt: exportedAt,
      updatedAt: exportedAt,
    };
    const fileInput = page.locator('input[type="file"]');
    const alert = page.getByRole('alert');

    await fileInput.setInputFiles({
      name: 'profiles.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'open2c-profiles',
          version: 1,
          exportedAt,
          profiles: [colliding, fresh],
        }),
      ),
    });
    await expect(page.getByRole('status')).toContainText('Imported 2 profiles.');
    await expect(page.locator('[data-profile-name]')).toHaveCount(5);
    await expect(page.locator('[data-profile-name="Fresh import"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="Collision import"]')).toBeVisible();
    await expect(page.locator('[data-profile-name="Hair-trigger"]')).toContainText('Active');

    await fileInput.setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not json'),
    });
    await expect(alert).toContainText('Invalid JSON file.');
    await expect(page.locator('[data-profile-name]')).toHaveCount(5);

    await fileInput.setInputFiles({
      name: 'version.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ format: 'open2c-profiles', version: 2, exportedAt, profiles: [] }),
      ),
    });
    await expect(alert).toContainText('Unsupported file version.');
    await expect(page.locator('[data-profile-name]')).toHaveCount(5);

    await fileInput.setInputFiles({
      name: 'bad-remap.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'open2c-profiles',
          version: 1,
          exportedAt,
          profiles: [
            {
              ...fresh,
              id: '87654321-4321-4321-8321-cba987654321',
              name: 'Bad remap',
              remap: [
                { from: 'a', to: 'b' },
                { from: 'x', to: 'b' },
              ],
            },
          ],
        }),
      ),
    });
    await expect(alert).toContainText('Profile 1 is not valid');
    await expect(alert).toContainText('remap');
    await expect(page.locator('[data-profile-name]')).toHaveCount(5);

    await fileInput.setInputFiles({
      name: 'huge.json',
      mimeType: 'application/json',
      buffer: Buffer.alloc(256 * 1024 + 1, 97),
    });
    await expect(alert).toContainText('too large');
    await expect(page.locator('[data-profile-name]')).toHaveCount(5);

    await page.reload();
    await expect(page.locator('[data-profile-name]')).toHaveCount(5);
    await expect(page.locator('[data-profile-name="Fresh import"]')).toBeVisible();
    await page.getByRole('button', { name: 'Apply profile Fresh import' }).click();
    await page.getByRole('link', { name: 'Button remap', exact: true }).click();
    await expect(page.locator('[data-active-profile]')).toHaveText('Fresh import');
    await expect(page.getByLabel('Map A to')).toHaveValue('b');
  });

  test('disables export when there are no profiles', async ({ page }) => {
    await installMockGamepad(page);
    await page.goto('/#/profiles');
    await expect(page.locator('[data-profile-name]')).toHaveCount(3);

    for (const name of ['Linear', 'Hair-trigger', 'Progressive']) {
      await page.getByRole('button', { name: `Delete profile ${name}` }).click();
      await expect(page.locator(`[data-profile-name="${name}"]`)).toHaveCount(0);
    }

    await expect(page.locator('[data-profile-name]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Export profiles' })).toBeDisabled();
  });
});
