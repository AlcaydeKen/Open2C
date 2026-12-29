import { expect, test, type Page } from '@playwright/test';
import { installMockHid, type MockHidHandle } from './helpers';

function mockHid(page: Page) {
  return page.evaluate(() => {
    const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
    if (!handle) {
      throw new Error('Mock HID is not installed.');
    }
    return {
      requestCalls: handle.adapter.requestCalls,
      sentReports: handle.device.sentReports.map((report) => ({
        reportId: report.reportId,
        prefix: report.bytes.slice(0, 3),
      })),
    };
  });
}

test.describe('Connection page with mock HID', () => {
  test('connects, shows device info, runs only the two read-only probes, and shows firmware v1.09', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'grant' });
    await page.goto('/#/connection');

    await expect(page.getByText('No controller selected.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Connect' }).click();

    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('8BitDo Ultimate 2C')).toBeVisible();
    await expect(page.getByText('0x2DC8', { exact: true })).toBeVisible();
    await expect(page.getByText('0x310A', { exact: true })).toBeVisible();
    await expect(page.getByText('0xFF7A', { exact: true })).toBeVisible();

    await expect(page.getByText('v1.09', { exact: true })).toBeVisible();
    await expect(page.getByText('81 05 00 21 01')).toBeVisible();
    await expect(page.getByText('22 6d 00 00 00 1b 30 01')).toBeVisible();
    await expect(page.getByText('81 05 c1 00')).toBeVisible();
    await expect(page.getByText('Reply received')).toHaveCount(2);

    const sent = await mockHid(page);
    expect(sent.requestCalls).toBe(1);
    expect(sent.sentReports).toEqual([
      { reportId: 0x81, prefix: [0x05, 0x00, 0x21] },
      { reportId: 0x81, prefix: [0x05, 0xc1, 0x00] },
    ]);
  });

  test('reconnects a known device without a new permission prompt', async ({ page }) => {
    await installMockHid(page, { knownDevice: true });
    await page.goto('/#/connection');

    await expect(page.getByText('Disconnected. Waiting to connect.', { exact: true })).toBeVisible();
    await expect(page.getByText('0x2DC8', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Connect', exact: true }).click();

    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('v1.09', { exact: true })).toBeVisible();
    expect((await mockHid(page)).requestCalls).toBe(0);
  });

  test('handles a disconnect event and reconnect', async ({ page }) => {
    await installMockHid(page, { request: 'grant' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();

    await page.evaluate(() => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      handle?.emitDisconnect();
    });

    await expect(page.getByText('Disconnected. Waiting to connect.', { exact: true })).toBeVisible();
    await expect(page.getByText('Reply received')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('v1.09', { exact: true })).toBeVisible();
    expect((await mockHid(page)).requestCalls).toBe(1);
  });

  test('disconnects with the Disconnect button', async ({ page }) => {
    await installMockHid(page, { request: 'grant' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Disconnect' }).click();

    await expect(page.getByText('Disconnected. Waiting to connect.', { exact: true })).toBeVisible();
    await expect(page.getByText('Reply received')).toHaveCount(0);
    await expect(page.getByText('v1.09', { exact: true })).toHaveCount(0);
  });

  test('shows a timeout when the c1 probe gets no reply', async ({ page }) => {
    await installMockHid(page, { request: 'grant', probeMode: 'c1-timeout' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();

    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('v1.09', { exact: true })).toBeVisible();
    await expect(page.getByText('No reply within 500 ms')).toHaveCount(1);
    await expect(page.getByText('Reply received')).toHaveCount(1);
    await expect(page.getByText('The controller did not answer the c1 probe.')).toBeVisible();
  });

  test('shows timeouts when the controller answers no probes', async ({ page }) => {
    await installMockHid(page, { request: 'grant', probeMode: 'no-reply' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();

    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('No reply within 500 ms')).toHaveCount(2);
    await expect(page.getByText('v1.09', { exact: true })).toHaveCount(0);
    await expect(
      page.getByText('The reply was missing or too short to read the firmware byte.'),
    ).toBeVisible();
  });

  test('shows a clear error when permission is denied', async ({ page }) => {
    await installMockHid(page, { request: 'deny' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();

    await expect(page.getByRole('alert')).toContainText(
      'Permission to use the controller was denied. Click Connect to try again.',
    );
    await expect(page.getByText('Connection error', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect' })).toBeEnabled();
    await expect(page.getByText('v1.09', { exact: true })).toHaveCount(0);
  });

  test('stays usable when the picker returns no device', async ({ page }) => {
    await installMockHid(page, { request: 'empty' });
    await page.goto('/#/connection');

    await page.getByRole('button', { name: 'Connect' }).click();

    await expect(page.getByRole('alert')).toContainText('No controller was selected.');
    await expect(page.getByText('No controller selected.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect' })).toBeEnabled();
    expect((await mockHid(page)).requestCalls).toBe(1);
  });
});
