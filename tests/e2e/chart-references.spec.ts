import { expect, test } from '@playwright/test'
import { demoTime } from '../../lib/workspace/market'

test('the same timestamped near-month OI change appears on the Dashboard, board and chart', async ({ page }) => {
  await page.goto('/demo/dashboard')
  const delta = page.getByTestId('symbol-RELIANCE').locator('.futures-oi')
  await expect(delta).toHaveText(/ΔOI [+-]?[\d,]+ · 12:30/)
  const value = await delta.innerText()
  await expect(delta).toHaveAttribute('title', /2026-12-29 expiry · 12:29 to 12:30 IST/)
  await page.goto('/demo/board')
  await expect(page.locator('[data-symbol="RELIANCE"] .futures-oi')).toHaveText(value)
  await page.goto('/demo/chart/RELIANCE')
  await expect(page.locator('.stock-quote .futures-oi')).toHaveText(value)
  await page.getByRole('button', { name: 'References', exact: true }).click()
  await expect(page.locator('.chart-reference-panel')).toContainText('Previous close 16 Dec 2026')
  await page.getByLabel('Show option open interest').check()
  await expect(page.locator('.chart-reference-panel')).toContainText('0s old')
  await expect(page.getByRole('button', { name: 'Adopt Put OI as my level' })).toBeVisible()
})

test('a stale chain cannot be adopted or presented as current', async ({ page }) => {
  await page.route('**/api/board-oi', route => route.fulfill({ json: {
    RELIANCE: { status: 'ok', call: 1500, put: 1300, expiry: '2026-12-29', capturedAt: demoTime - 180_000 },
  } }))
  await page.goto('/demo/chart/RELIANCE')
  await page.getByRole('button', { name: 'References', exact: true }).click()
  await page.getByLabel('Show option open interest').check()
  await expect(page.locator('.chart-reference-panel')).toContainText('Stale snapshot')
  await expect(page.getByRole('button', { name: /Adopt .* OI as my level/ })).toHaveCount(0)
})

test('the mobile legend never covers candles or level pills', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo/chart/RELIANCE?timeframe=1D')
  const legend = page.locator('.stock-plot .chart-legend')
  await expect(legend).toBeVisible()
  const plot = page.locator('[data-chart-plot] canvas').first()
  await expect(plot).toBeVisible()
  const labels = await legend.boundingBox()
  const drawing = await plot.boundingBox()
  expect(labels && drawing && labels.y + labels.height <= drawing.y + 1).toBe(true)
})
