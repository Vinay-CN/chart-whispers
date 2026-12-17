import { expect, test } from '@playwright/test'

test('application shell loads and opens the demo', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Chart Whispers', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Open demo' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})
