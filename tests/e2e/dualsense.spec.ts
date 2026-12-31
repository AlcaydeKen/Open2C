import { expect, test } from '@playwright/test';
import { installMockHid, type MockHidHandle } from './helpers';

function dualsenseInputData(): number[] {
  // 63 data bytes after report ID 0x01 (the parser prepends the report ID).
  const data = new Array(63).fill(0);
  data[32] = 0x05; // touch point 0: contact, id 5
  data[33] = 0xe8;
  data[34] = 0x43; // x = 1000, y = 500
  data[35] = 0x1f;
  data[36] = 0x82; // touch point 1: no contact, id 2
  data[41] = 0x23; // right trigger status
  data[42] = 0x15; // left trigger status
  data[52] = (2 << 4) | 7; // battery: full, 70%
  return data;
}

async function readSent(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
    return handle?.device.sentReports ?? [];
  });
}

test.describe('Sony DualSense over mock WebHID', () => {
  test('shows battery, touchpad, trigger status, firmware, and preview with neutral reset', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'grant', profile: 'dualsense' });
    await page.goto('/#/connection');

    await expect(page.getByText('No controller selected.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Connect', exact: true }).click();

    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('Sony DualSense').first()).toBeVisible();
    await expect(page.getByText('0x054C', { exact: true })).toBeVisible();
    await expect(page.getByText('0x0CE6', { exact: true })).toBeVisible();
    await expect(page.locator('[data-device-driver="sony-dualsense"]')).toBeVisible();
    await expect(page.locator('[data-connection-tier="vendor-read-only"]')).toHaveText(
      'Vendor Read-Only Telemetry',
    );
    await expect(page.getByRole('heading', { name: 'DualSense telemetry & preview' })).toBeVisible();
    await expect(page.getByText('Firmware (feature 0x20): DS-FW-1.0')).toBeVisible();

    await page.evaluate((bytes) => {
      const handle = (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid;
      handle?.emitInputReport(0x01, bytes);
    }, dualsenseInputData());

    await expect(page.getByText('70%', { exact: true })).toBeVisible();
    await expect(page.getByText('Full', { exact: true })).toBeVisible();
    await expect(page.getByText('USB', { exact: true })).toBeVisible();
    await expect(page.getByText('Point 1: contact 5 at 1000, 500. Point 2: no contact')).toBeVisible();
    await expect(page.getByText('state 2 · stop 3')).toBeVisible();
    await expect(page.getByText('state 1 · stop 5')).toBeVisible();
    await expect(page.getByRole('img', { name: /Touchpad trace/ })).toBeVisible();

    const optIn = page.getByLabel(/Opt in to volatile LED, rumble, and trigger preview/);
    await expect(page.getByRole('button', { name: 'Send preview' })).toBeDisabled();
    await optIn.check();
    await page.getByRole('button', { name: 'Send preview' }).click();

    let sent = await readSent(page);
    expect(sent).toHaveLength(1);
    expect(sent[0].reportId).toBe(0x02);
    expect(sent[0].bytes).toHaveLength(47);
    expect(sent[0].bytes[0]).toBe(0x1f);
    expect(sent[0].bytes.slice(41, 44)).toEqual([13, 148, 136]);
    expect(sent[0].bytes[44]).toBe(1);
    await expect(page.getByText(/Active · lightbar 13\/148\/136/)).toBeVisible();

    await page.getByRole('button', { name: 'Stop preview (neutral reset)' }).click();
    await expect(page.getByText(/Inactive · neutral report is sent/)).toBeVisible();
    sent = await readSent(page);
    expect(sent).toHaveLength(2);
    expect(sent[1].reportId).toBe(0x02);
    expect(sent[1].bytes[0]).toBe(0x1f);
    expect(sent[1].bytes.slice(1).every((byte) => byte === 0)).toBe(true);

    // Sending a preview and then leaving the page sends a neutral reset on unmount.
    await page.getByRole('button', { name: 'Send preview' }).click();
    sent = await readSent(page);
    expect(sent).toHaveLength(3);
    await page.getByRole('link', { name: 'Diagnostics', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Diagnostics', level: 1 })).toBeVisible();
    await expect.poll(async () => (await readSent(page)).length).toBeGreaterThanOrEqual(4);
    sent = await readSent(page);
    const last = sent[sent.length - 1];
    expect(last.reportId).toBe(0x02);
    expect(last.bytes[0]).toBe(0x1f);
    expect(last.bytes.slice(1).every((byte) => byte === 0)).toBe(true);
  });

  test('also works from the Controllers explorer with telemetry gating', async ({ page }) => {
    await installMockHid(page, { request: 'grant', profile: 'dualsense' });
    await page.goto('/#/controllers');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(
      page.getByRole('main').locator('[data-catalog-driver="sony-dualsense"]'),
    ).toContainText('Connected');
  });
});
