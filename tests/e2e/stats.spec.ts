import { expect, test, type Page } from '@playwright/test'

const screenshots = 'docs/evidence/screenshots/stats/'

async function runReliance(page: Page) {
  const panel = page.locator('#historical-backtest')
  await panel.getByRole('combobox', { name: 'Period', exact: true }).selectOption('3')
  await panel.getByRole('combobox', { name: 'Replay timeframe' }).selectOption('1D')
  await panel.getByRole('button', { name: 'Run backtest' }).click()
  const results = panel.getByRole('region', { name: 'Backtest results' })
  await expect(results.getByRole('heading', { name: 'RELIANCE · 3M · 1D' })).toBeVisible()
  await expect(results.getByText(/[1-9]\d* touch markers/)).toBeVisible()
  await expect(panel.getByRole('status')).toHaveText('Run saved on this device.')
  await results.getByRole('group', { name: 'RELIANCE candlestick chart' }).scrollIntoViewIfNeeded()
  await expect(results.locator('canvas').first()).toBeVisible()
  return results
}

test('demo Stats shows a hit rate and saves a RELIANCE 3M replay', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Try demo mode', exact: false }).click()
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByTestId('overall-hit-rate')).toHaveText('68.3%')
  await page.getByRole('button', { name: '7', exact: true }).click()
  await expect(page.getByText('14 resolved')).toBeVisible()
  await page.getByRole('button', { name: '30', exact: true }).click()
  const stockTable = page.getByRole('heading', { name: 'By stock', exact: true }).locator('..')
  await stockTable.getByRole('button', { name: 'Stock', exact: true }).click()
  await expect(stockTable.getByRole('columnheader', { name: /^Stock/ })).toHaveAttribute('aria-sort', 'ascending')
  await page.locator('#historical-backtest').getByRole('combobox', { name: 'Stock', exact: true }).selectOption('RELIANCE')
  await runReliance(page)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chart-whispers:demo-backtest-runs') ?? '[]'))
  expect(stored).toHaveLength(4)
  expect(stored.every((row: { result: { level: { symbol: string }; months: number } }) =>
    row.result.level.symbol === 'RELIANCE' && row.result.months === 3)).toBe(true)
})

test('mobile Stats review and deactivate persist, and the stock link opens the chart replay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo/stats')
  const state = page.locator('.stale-levels')
  const reliance = state.getByRole('listitem').filter({ hasText: 'RELIANCE · S1' })
  const resistance = state.getByRole('listitem').filter({ hasText: 'RELIANCE · R1' })
  await reliance.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(reliance).toHaveCount(0)
  await resistance.getByRole('button', { name: 'Deactivate' }).click()
  await expect(resistance).toHaveCount(0)
  await page.reload()
  await expect(reliance).toHaveCount(0)
  await expect(resistance).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Stats' })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('link', { name: 'RELIANCE', exact: true }).click()
  await expect(page).toHaveURL(/\/demo\/chart\/RELIANCE$/)
  await runReliance(page)
})

test('all-stock replay reports missing symbols and saves results for the available stocks', async ({ page }) => {
  await page.route('**/api/backtest', async route => {
    if (route.request().postDataJSON().symbol === 'TATASTEEL') {
      await route.fulfill({ status: 502, json: { error: 'Historical candles are unavailable.' } })
    } else await route.continue()
  })
  await page.goto('/demo/stats')
  const panel = page.locator('#historical-backtest')
  await panel.getByRole('combobox', { name: 'Stock', exact: true }).selectOption('*')
  await panel.getByRole('combobox', { name: 'Period', exact: true }).selectOption('1')
  await panel.getByRole('button', { name: 'Run backtest' }).click()
  await expect(panel.getByRole('heading', { name: 'All stocks · 1M · 1D' })).toBeVisible()
  await expect(panel.getByText('Results omit unavailable symbols TATASTEEL.')).toBeVisible()
  await panel.getByRole('combobox', { name: 'Chart stock' }).selectOption('RELIANCE')
  await expect(panel.getByRole('group', { name: 'RELIANCE candlestick chart' })).toBeVisible()
  await expect(panel.getByRole('status')).toHaveText('Run saved on this device.')
})

test.describe('Stats screenshots', () => {
  test.skip(process.env.STATS_SCREENSHOTS !== '1', 'Run with STATS_SCREENSHOTS=1 to capture Stats evidence.')

  test('desktop Stats and historical replay', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1050 })
    await page.goto('/demo/stats')
    await expect(page.getByTestId('overall-hit-rate')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: screenshots + 'desktop.png', animations: 'disabled' })
    await page.locator('#historical-backtest').getByRole('combobox', { name: 'Stock', exact: true }).selectOption('RELIANCE')
    await runReliance(page)
    await page.locator('#historical-backtest').screenshot({ path: screenshots + 'backtest.png', animations: 'disabled' })
  })

  test('mobile Stats', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/demo/stats')
    await expect(page.getByTestId('overall-hit-rate')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: screenshots + 'mobile.png', animations: 'disabled' })
  })
})
