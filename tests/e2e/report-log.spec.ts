import { expect, test, type Page } from '@playwright/test';
import {
  installMockGamepad,
  installMockHid,
  readDownloadText,
  setMockGamepad,
  type MockHidHandle,
} from './helpers';

async function entryCount(page: Page): Promise<number> {
  const value = await page.locator('[data-log-count]').getAttribute('data-log-count');
  return Number(value ?? '0');
}

test.describe('Optional report log', () => {
  test('is off by default, logs gamepad and HID traffic when enabled, clears, exports, and resets on reload', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'grant' });
    await installMockGamepad(page);
    await page.goto('/#/report-log');

    await expect(page.getByRole('heading', { name: 'Report log', level: 1 })).toBeVisible();
    await expect(page.getByText('The report log can contain controller input and HID reports.')).toBeVisible();
    const toggle = page.getByRole('checkbox', { name: 'Enable report log' });
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('[data-log-count]')).toHaveAttribute('data-log-count', '0');
    await expect(page.locator('[data-log-count]')).toContainText('0 / 5000');
    await expect(page.getByRole('button', { name: 'Export log' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Clear' })).toBeDisabled();

    await setMockGamepad(page, { connected: true, buttons: [1], axes: [0, 0, 0, 0] });
    await page.waitForTimeout(200);
    expect(await entryCount(page)).toBe(0);

    await toggle.check();
    await expect(toggle).toBeChecked();
    await expect
      .poll(async () => entryCount(page))
      .toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-log-entry="gamepad"]').first()).toBeVisible();

    const beforeChange = await entryCount(page);
    await setMockGamepad(page, { connected: true, buttons: [0, 1], axes: [0, 0, 0, 0] });
    await expect.poll(async () => entryCount(page)).toBeGreaterThan(beforeChange);

    await page.getByRole('link', { name: 'Connection', exact: true }).click();
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Report log', exact: true }).click();
    await expect.poll(async () => entryCount(page)).toBeGreaterThanOrEqual(beforeChange + 5);
    await expect(page.locator('[data-log-entry="hid"]').first()).toBeVisible();
    await expect(page.locator('[data-log-entry="hid"]').first()).toContainText(
      'HID in report 0x02',
    );

    const sentReports = await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      return handle?.device.sentReports.map((report) => report.reportId) ?? [];
    });
    expect(sentReports).toEqual([0x81, 0x81]);

    const totalBeforeExport = await entryCount(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export log' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^open2c-report-log-.+\.json$/);
    const exported = JSON.parse(await readDownloadText(download));
    expect(exported.format).toBe('open2c-report-log');
    expect(exported.version).toBe(1);
    expect(new Date(exported.exportedAt).toISOString()).toBe(exported.exportedAt);
    expect(exported.dropped).toBe(0);
    expect(exported.entries).toHaveLength(totalBeforeExport);
    const hidEntries = exported.entries.filter(
      (entry: { source: string }) => entry.source === 'hid',
    );
    expect(hidEntries.map((entry: { direction: string }) => entry.direction)).toEqual([
      'out',
      'in',
      'out',
      'in',
    ]);
    expect(hidEntries[0].reportId).toBe(0x81);
    expect(hidEntries[0].hex.startsWith('05 00 21 01')).toBe(true);
    expect(hidEntries[1].reportId).toBe(0x02);
    expect(hidEntries[1].hex.startsWith('22 6d')).toBe(true);
    const gamepadEntries = exported.entries.filter(
      (entry: { source: string }) => entry.source === 'gamepad',
    );
    expect(gamepadEntries.length).toBeGreaterThanOrEqual(2);
    expect(gamepadEntries[0]).toHaveProperty('buttons');
    expect(gamepadEntries[0]).toHaveProperty('sampledAt');
    expect(gamepadEntries[0]).toHaveProperty('deviceTimestamp');
    expect(
      exported.entries.every(
        (entry: { seq: number; at: string; source: string; direction: string }) =>
          typeof entry.seq === 'number' &&
          typeof entry.at === 'string' &&
          (entry.source === 'hid' || entry.source === 'gamepad') &&
          (entry.direction === 'in' || entry.direction === 'out'),
      ),
    ).toBe(true);

    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.locator('[data-log-count]')).toHaveAttribute('data-log-count', '0');
    await expect(page.locator('[data-log-dropped]')).toHaveAttribute('data-log-dropped', '0');
    await expect(page.getByRole('button', { name: 'Export log' })).toBeDisabled();
    await expect(toggle).toBeChecked();

    await setMockGamepad(page, { connected: true, buttons: [1], axes: [0, 0, 0, 0] });
    await expect.poll(async () => entryCount(page)).toBeGreaterThanOrEqual(1);

    await toggle.uncheck();
    await expect(page.locator('[data-log-count]')).toHaveAttribute('data-log-count', '0');
    await setMockGamepad(page, { connected: true, buttons: [0, 1], axes: [0, 0, 0, 0] });
    await page.waitForTimeout(200);
    expect(await entryCount(page)).toBe(0);

    await page.reload();
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('[data-log-count]')).toHaveAttribute('data-log-count', '0');
    await expect(page.getByRole('button', { name: 'Export log' })).toBeDisabled();
    const storage = await page.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length,
      cookies: document.cookie,
    }));
    expect(storage).toEqual({ local: 0, session: 0, cookies: '' });
  });
});
