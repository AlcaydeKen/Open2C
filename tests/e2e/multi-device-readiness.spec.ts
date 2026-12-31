import { expect, test, type Page } from '@playwright/test';
import {
  installMockHid,
  readDownloadText,
  type MockHidHandle,
} from './helpers';

const CUSTOM_MANIFEST = {
  format: 'open2c-device-manifest',
  version: 1,
  id: 'custom-test-pad',
  name: 'Custom Test Pad',
  evidence: 'generated-draft',
  origin: 'custom',
  match: { vendorId: 0x1234, productIds: [0x5678], usagePages: [0x01] },
  capabilities: {
    readVerified: false,
    writeVerified: false,
    readOnlyProbes: false,
    telemetry: false,
  },
};

async function uploadManifest(page: Page, manifest: unknown): Promise<void> {
  await page.locator('#manifest-file-input').setInputFiles({
    name: 'device-manifest.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(manifest)),
  });
}

/** Tiny two-device WebHID mock: first picker call returns a 2C, second a generic pad. */
async function installTwoDeviceMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type ReportListener = (event: { reportId: number; data: DataView }) => void;
    const identifyReply = [0x22, 0x6d, 0x00, 0x00, 0x00, 0x1b, 0x30, 0x01];
    const c1Reply = [
      0x05, 0x00, 0x00, 0xc1, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0x34, 0x84, 0x00, 0xf0, 0x33,
      0x84, 0x00, 0x00, 0x10,
    ];

    function createDevice(config: {
      vendorId: number;
      productId: number;
      productName: string;
      collections: unknown[];
      probeReply: boolean;
    }) {
      const listeners = new Set<ReportListener>();
      return {
        ...config,
        opened: false,
        sentReports: [] as Array<{ reportId: number; bytes: number[] }>,
        async open() {
          this.opened = true;
        },
        async close() {
          this.opened = false;
        },
        addEventListener(_type: string, listener: ReportListener) {
          listeners.add(listener);
        },
        removeEventListener(_type: string, listener: ReportListener) {
          listeners.delete(listener);
        },
        emitReport(reportId: number, bytes: number[]) {
          const copy = Uint8Array.from(bytes);
          const event = { reportId, data: new DataView(copy.buffer) };
          for (const listener of [...listeners]) {
            listener(event);
          }
        },
        async sendReport(reportId: number, data: BufferSource) {
          const view =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
          const bytes = Array.from(view);
          this.sentReports.push({ reportId, bytes });
          if (!config.probeReply) {
            return;
          }
          const isC1 = bytes[1] === 0xc1;
          setTimeout(() => {
            this.emitReport(0x02, isC1 ? c1Reply : identifyReply);
          }, 0);
        },
      };
    }

    const u2c = createDevice({
      vendorId: 0x2dc8,
      productId: 0x310a,
      productName: '8BitDo Ultimate 2C',
      probeReply: true,
      collections: [
        {
          usagePage: 0xff7a,
          usage: 0x01,
          type: 'application',
          children: [],
          inputReports: [],
          outputReports: [],
          featureReports: [],
        },
      ],
    });
    const generic = createDevice({
      vendorId: 0x1234,
      productId: 0x5678,
      productName: 'Generic USB Gamepad',
      probeReply: false,
      collections: [
        {
          usagePage: 0x01,
          usage: 0x05,
          type: 'application',
          children: [],
          inputReports: [],
          outputReports: [],
          featureReports: [],
        },
      ],
    });
    const devices = [u2c, generic];
    let pickIndex = 0;
    const adapter = {
      requestCalls: 0,
      async requestDevice() {
        adapter.requestCalls += 1;
        const device = devices[pickIndex] ?? devices[devices.length - 1];
        pickIndex += 1;
        return device ? [device] : [];
      },
      async getDevices() {
        return [];
      },
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(navigator, 'hid', { value: adapter, configurable: true });
    (window as unknown as { __open2cMultiMock?: { devices: typeof devices } }).__open2cMultiMock =
      { devices };
  });
}

test.describe('Multi-device readiness engine', () => {
  test('switches between connected controllers and shows a different readiness pipeline for each', async ({
    page,
  }) => {
    await installTwoDeviceMock(page);
    await page.goto('/#/connection');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Onboard writer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Onboard writer', level: 1 })).toBeVisible();

    const switcher = page.getByRole('list', { name: 'Connected controllers' });
    await expect(switcher.getByRole('button')).toHaveCount(1);
    await expect(page.locator('[data-readiness-step="manifest"]')).toHaveAttribute(
      'data-status',
      'done',
    );
    await expect(page.locator('[data-readiness-step="channel"]')).toHaveAttribute(
      'data-status',
      'done',
    );
    await expect(page.locator('[data-readiness-step="backup"]')).toHaveAttribute(
      'data-status',
      'current',
    );
    await expect(page.locator('[data-readiness-step="ready"]')).toHaveAttribute(
      'data-status',
      'blocked',
    );

    await page.getByRole('button', { name: 'Connect another controller' }).click();
    await expect(switcher.getByRole('button')).toHaveCount(2);
    await expect(switcher.getByRole('button', { pressed: true })).toContainText(
      'Universal Gamepad',
    );
    await expect(page.locator('[data-readiness-step="manifest"]')).toHaveAttribute(
      'data-status',
      'current',
    );
    await expect(page.locator('[data-readiness-step="channel"]')).toHaveAttribute(
      'data-status',
      'blocked',
    );

    await switcher.getByRole('button', { name: /8BitDo Ultimate 2C/ }).click();
    await expect(page.locator('[data-readiness-step="manifest"]')).toHaveAttribute(
      'data-status',
      'done',
    );
    await expect(page.locator('[data-readiness-step="channel"]')).toHaveAttribute(
      'data-status',
      'done',
    );

    const sent = await page.evaluate(() => {
      const mock = (window as unknown as { __open2cMultiMock?: { devices: Array<{ vendorId: number; sentReports: Array<{ reportId: number }> }> } }).__open2cMultiMock;
      return (mock?.devices ?? []).map((device) => ({
        vendorId: device.vendorId,
        reportIds: device.sentReports.map((report) => report.reportId),
      }));
    });
    const generic = sent.find((entry) => entry.vendorId === 0x1234);
    expect(generic?.reportIds).toEqual([]);
    const u2c = sent.find((entry) => entry.vendorId === 0x2dc8);
    expect(u2c?.reportIds.length).toBeGreaterThan(0);
    expect(u2c?.reportIds.every((reportId) => reportId === 0x81)).toBe(true);
  });

  test('imports, exports, and deletes a custom manifest while keeping writes locked', async ({
    page,
  }) => {
    await page.goto('/#/controllers');
    await expect(page.getByRole('heading', { name: 'Device manifests' })).toBeVisible();

    const badManifest = {
      ...CUSTOM_MANIFEST,
      capabilities: { ...CUSTOM_MANIFEST.capabilities, writeVerified: true },
    };
    await uploadManifest(page, badManifest);
    await expect(page.getByRole('alert')).toContainText('writeVerified');
    await expect(page.locator('main')).not.toContainText('Custom Test Pad');

    await uploadManifest(page, CUSTOM_MANIFEST);
    await expect(page.getByRole('status').filter({ hasText: 'Imported Custom Test Pad' })).toBeVisible();
    const catalogButton = page.locator('main button[data-catalog-driver="custom-test-pad"]');
    await expect(catalogButton).toBeVisible();
    await expect(catalogButton).toContainText('Custom (unverified)');
    const manifestRow = page.locator('li[data-manifest-id="custom-test-pad"]');
    await expect(manifestRow).toContainText('Custom (unverified)');
    await expect(manifestRow).toContainText('Writes stay locked');

    const downloadPromise = page.waitForEvent('download');
    await manifestRow.getByRole('button', { name: 'Export Custom Test Pad manifest' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('custom-test-pad.json');
    const exported = JSON.parse(await readDownloadText(download)) as typeof CUSTOM_MANIFEST;
    expect(exported.id).toBe('custom-test-pad');
    expect(exported.capabilities.writeVerified).toBe(false);

    await manifestRow.getByRole('button', { name: 'Delete Custom Test Pad manifest' }).click();
    await expect(page.locator('li[data-manifest-id="custom-test-pad"]')).toHaveCount(0);
    await expect(catalogButton).toHaveCount(0);
  });

  test('Probe & Ready wizard inspects, runs opt-in read-only probes, and exports a valid draft', async ({
    page,
  }) => {
    await installMockHid(page, { request: 'grant', profile: 'u2c' });
    await page.goto('/#/connection');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Onboard writer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Onboard writer', level: 1 })).toBeVisible();

    const sentBefore = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device.sentReports
          .length ?? -1,
    );

    await page.getByRole('button', { name: 'Inspect device' }).click();
    const result = page.locator('[data-wizard-inspected="true"]');
    await expect(result).toBeVisible();
    await expect(result).toContainText('8BitDo Ultimate 2C (builtin, hardware-verified)');
    await expect(result).toContainText('0xFF7A');
    await expect(result).toContainText('Unknown — needs hardware capture');

    const sentAfterInspect = await page.evaluate(
      () =>
        (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device.sentReports
          .length ?? -1,
    );
    expect(sentAfterInspect).toBe(sentBefore);

    await page.getByRole('button', { name: 'Run read-only probes' }).click();
    await expect(result).toContainText('identify');
    await expect(result).toContainText('c1');
    await expect(
      page.getByRole('status').filter({ hasText: 'no write, commit, or erase command was sent' }),
    ).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export device-manifest.json' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('device-manifest.json');
    const draft = JSON.parse(await readDownloadText(download)) as {
      format: string;
      id: string;
      origin: string;
      evidence: string;
      capabilities: { writeVerified: boolean };
      probes?: Array<{ id: string; readOnly: boolean }>;
      onboard?: unknown;
    };
    expect(draft.format).toBe('open2c-device-manifest');
    expect(draft.id).toBe('draft-2dc8-310a');
    expect(draft.origin).toBe('custom');
    expect(draft.evidence).toBe('generated-draft');
    expect(draft.capabilities.writeVerified).toBe(false);
    expect(draft.onboard).toBeUndefined();
    expect(draft.probes?.map((probe) => probe.id)).toEqual(['identify', 'c1']);
    expect(draft.probes?.every((probe) => probe.readOnly)).toBe(true);

    const sentAfterProbes = await page.evaluate(() =>
      (window as unknown as { __open2cMockHid?: MockHidHandle }).__open2cMockHid?.device.sentReports.map(
        (report) => report.reportId,
      ),
    );
    expect(sentAfterProbes?.length).toBeGreaterThan(sentBefore);
    expect(sentAfterProbes?.every((reportId) => reportId === 0x81)).toBe(true);
  });
});
