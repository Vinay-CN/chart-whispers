import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('review interval and distance persist and export with the whole demo workspace', async ({ page }) => {
  await page.goto('/demo/settings')
  await page.getByLabel('Review interval in days').fill('7')
  await page.getByLabel('Distance unit').selectOption('atr')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Review interval in days')).toHaveValue('7')
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export all data' }).click()
  const payload = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'))
  expect(payload).toMatchObject({ demo: true, schema: 1, user_settings: [{ distance_mode: 'atr', stale_review_days: 7 }] })
  for (const key of ['levels', 'boards', 'alert_events', 'level_outcomes']) expect(payload[key].length).toBeGreaterThan(0)
  for (const key of ['journal_entries','backtest_runs','level_templates']) expect(payload[key]).toEqual([])
  await expect(page.getByText('Delete account')).toHaveCount(0)
  await page.goto('/demo/stats')
  await expect(page.locator('.stale-levels')).toContainText('after 7 days')
})

test('a stale-level reminder reveals the exact level on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo/stats')
  await page.locator('.stale-levels').getByRole('link', { name: 'RELIANCE · R2' }).click()
  await expect(page.getByRole('dialog', { name: 'Chart levels' })).toBeVisible()
  const item = page.getByTestId('chart-level').filter({ hasText: 'R2' })
  await expect(item).toBeFocused()
  await expect(item).toBeInViewport()
  expect(new URL(page.url()).hash).toBe('#' + await item.getAttribute('id'))
})
