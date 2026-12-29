import { expect, test } from '@playwright/test';

test('shell loads, shows the limit notice, and navigates to support', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Connection', level: 1 })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('Read-only diagnostics.');

  await page.getByRole('link', { name: 'Support', exact: true }).click();
  await expect(page).toHaveURL(/#\/support$/);
  await expect(page.getByRole('heading', { name: 'Support', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Browser checks' })).toBeVisible();

  await page.getByRole('tab', { name: 'Stock v1.09 limit' }).click();
  await expect(page.getByText('No stick or trigger setting was readable.')).toBeVisible();
});
