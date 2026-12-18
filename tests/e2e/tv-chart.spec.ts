import { expect, test, type Page } from '@playwright/test'
import { formatPrice } from '../../components/market-format'

const route = '/demo/chart/RELIANCE?timeframe=1D'
const captures = 'docs/evidence/screenshots/tv-chart/'

async function captureNativeLabels(page: Page) {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (/^[SR][12]$/.test(text)) {
        const scale = this.canvas.getBoundingClientRect().height / this.canvas.height
        this.canvas.dataset['drawn' + text] = String(this.getTransform().transformPoint({ x, y }).y * scale)
      }
      if (maxWidth === undefined) return fillText.call(this, text, x, y)
      return fillText.call(this, text, x, y, maxWidth)
    }
  })
}

test('RELIANCE native price line labels render and dragging S1 updates Dashboard', async ({ page }) => {
  await captureNativeLabels(page)
  await page.goto(route)
  const chart = page.getByRole('group', { name: 'RELIANCE candlestick chart' }).first()
  for (const label of ['s1', 's2', 'r1', 'r2']) {
    await expect(chart.locator('canvas[data-drawn-' + label + ']').first()).toBeVisible()
  }
  const plot = chart.locator('[data-chart-plot] canvas').first()
  const plotBox = await plot.boundingBox()
  const s1Axis = chart.locator('canvas[data-drawn-s1]').first()
  const axisBox = await s1Axis.boundingBox()
  if (!plotBox || !axisBox) throw new Error('The chart plot and S1 label must both be visible.')
  const labelY = axisBox.y + Number(await s1Axis.getAttribute('data-drawn-s1'))
  const x = plotBox.x + plotBox.width * .5
  const initial = await chart.getAttribute('aria-describedby')
  const legend = chart.locator('.chart-legend')
  await expect(legend).toBeVisible()
  const lastCandle = await legend.getAttribute('data-candle-time')
  await page.mouse.move(x, plotBox.y + plotBox.height * .48)
  await expect(legend).not.toHaveAttribute('data-candle-time', lastCandle!)
  await page.mouse.move(x, labelY - 3)
  await page.mouse.down()
  await page.mouse.move(x, labelY + 26, { steps: 10 })
  await page.mouse.up()
  const savedS1 = () => page.evaluate(() => JSON.parse(localStorage.getItem('chart-whispers:demo:v1') ?? '{}')
    .levels?.find((level: { symbol: string; label: string }) => level.symbol === 'RELIANCE' && level.label === 'S1'))
  await expect.poll(async () => (await savedS1())?.revision).toBe(2)
  const moved = await savedS1()
  await expect(chart.locator('[id=' + JSON.stringify(initial) + ']')).toContainText('S1 ' + formatPrice(moved.low))
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByTestId('symbol-RELIANCE').getByTestId('level-ladder')).toContainText('S1 ' + formatPrice(moved.low))
  await expect(page.getByRole('link', { name: 'Charts by TradingView', exact: true })).toHaveAttribute('href', 'https://www.tradingview.com/')
})

test.describe('dark chart screenshots', () => {
  test.skip(process.env.TV_CHART_SCREENSHOTS !== '1', 'Run with TV_CHART_SCREENSHOTS=1.')
  test('symbol chart and Watch Board', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(route)
    const chart = page.getByRole('group', { name: 'RELIANCE candlestick chart' }).first()
    await expect(chart.locator('canvas').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const plot = await chart.locator('[data-chart-plot]').boundingBox()
    if (!plot) throw new Error('Price pane is unavailable.')
    await page.mouse.move(plot.x + plot.width * .6, plot.y + plot.height * .52)
    await page.screenshot({ path: captures + 'symbol-chart.png', animations: 'disabled' })
    await page.goto('/demo/board')
    const cards = page.getByTestId('watch-chart')
    await expect(cards.first().locator('canvas').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: captures + 'watch-board.png', animations: 'disabled' })
  })

  test('mobile symbol chart', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(route)
    const chart = page.getByRole('group', { name: 'RELIANCE candlestick chart' }).first()
    await expect(chart.locator('.chart-legend')).toBeVisible()
    await expect(chart.locator('canvas').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: captures + 'mobile.png', animations: 'disabled' })
  })

  test('historical chart', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/demo/stats')
    const replay = page.locator('#historical-backtest')
    await replay.getByRole('combobox', { name: 'Stock', exact: true }).selectOption('RELIANCE')
    await replay.getByRole('button', { name: 'Run backtest' }).click()
    const results = replay.getByRole('region', { name: 'Backtest results' })
    await expect(results.getByText(/[1-9]\d* touch markers/)).toBeVisible()
    const chart = results.getByRole('group', { name: 'RELIANCE candlestick chart' })
    await chart.scrollIntoViewIfNeeded()
    await expect(chart.locator('canvas').first()).toBeVisible()
    await results.getByRole('checkbox', { name: 'PDH / PDL' }).check()
    await page.evaluate(() => document.fonts.ready)
    await replay.screenshot({ path: captures + 'backtest.png', animations: 'disabled' })
  })
})
