import { expect, test, type Page } from '@playwright/test'

const phase = process.env.LEVEL_VISIBILITY_SCREENSHOTS
const folder = 'docs/evidence/screenshots/levels-visibility/'

async function zoomPriceScale(page: Page) {
  const plot = page.locator('[data-chart-plot] canvas').first()
  await expect(plot).toBeVisible()
  const box = await plot.boundingBox()
  if (!box) throw new Error('Price pane is unavailable.')
  const x = box.x + box.width + 24
  await page.mouse.move(x, box.y + box.height * .76)
  await page.mouse.down()
  await page.mouse.move(x, box.y + box.height * .13, { steps: 12 })
  await page.mouse.up()
}

test('manual zoom reveals edge badges, jump pans to the level, and fit restores every level', async ({ page }) => {
  await page.addInitScript(() => {
    const levels = [
      ['S2', 700, 'support'],
      ['S1', 950, 'support'],
      ['R1', 1600, 'resistance'],
      ['R2', 2100, 'resistance'],
    ].map(([label, price, kind], index) => ({
      label, kind, id: 'visibility-' + index, symbol: 'RELIANCE', low: price, high: price,
      timeframe: '1D', notes: '', tags: [], active: true, revision: 1,
    }))
    localStorage.setItem('chart-whispers:demo:v1', JSON.stringify({ levels, templates: [], distanceMode: 'percent', approachPct: .5, seedVersion: 2 }))
  })
  await page.goto('/demo/chart/RELIANCE?timeframe=1D')
  const chart = page.getByRole('group', { name: 'RELIANCE candlestick chart' })
  const above = chart.getByRole('group', { name: 'Levels above view' })
  const below = chart.getByRole('group', { name: 'Levels below view' })
  await expect(chart.getByRole('button', { name: 'Focus levels' })).toHaveAttribute('aria-pressed', 'true')
  await chart.getByRole('button', { name: 'Focus levels' }).click()
  await expect(chart.getByRole('button', { name: 'Focus levels' })).toHaveAttribute('aria-pressed', 'false')
  await expect(above.or(below)).toHaveCount(0)

  await zoomPriceScale(page)
  const r2 = above.getByRole('button', { name: /R2 ₹2,100.*↑/ })
  await expect(r2).toBeVisible()
  await r2.click()
  await expect(r2).toHaveCount(0)
  await expect(below.getByRole('button', { name: /S2.*↓/ })).toBeVisible()

  await page.keyboard.press('f')
  await expect(above.or(below)).toHaveCount(0)
  await zoomPriceScale(page)
  await expect(r2).toBeVisible()
  await chart.getByRole('button', { name: 'Fit levels' }).click()
  await expect(above.or(below)).toHaveCount(0)
})

test('hovering a saved level shows its price, distance and history fields', async ({ page }) => {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'S1') {
        const ratio = this.canvas.getBoundingClientRect().height / this.canvas.height
        this.canvas.dataset.levelY = String(this.getTransform().transformPoint({ x, y }).y * ratio)
      }
      if (maxWidth === undefined) return fillText.call(this, text, x, y)
      return fillText.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto('/demo/chart/RELIANCE?timeframe=1D')
  const chart = page.getByRole('group', { name: 'RELIANCE candlestick chart' })
  const label = chart.locator('canvas[data-level-y]').first()
  await expect(label).toBeVisible()
  const axis = await label.boundingBox()
  const plot = await chart.locator('[data-chart-plot] canvas').first().boundingBox()
  if (!axis || !plot) throw new Error('Level axis label and chart must be visible.')
  const y = axis.y + Number(await label.getAttribute('data-level-y')) - 3
  await page.mouse.move(plot.x + plot.width * .55, y)
  const tooltip = chart.getByRole('tooltip')
  await expect(tooltip).toContainText(/S1 ₹/)
  await expect(tooltip).toContainText('Distance')
  await expect(tooltip).toContainText('Last touched')
  await expect(tooltip).toContainText('Hit rate')
})

test.describe('level visibility evidence', () => {
  test.skip(phase !== 'before' && phase !== 'after', 'Set LEVEL_VISIBILITY_SCREENSHOTS to before or after.')

  for (const screen of ['symbol', 'board', 'backtest'] as const) {
    test(screen, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 })
      if (screen === 'symbol') await page.goto('/demo/chart/RELIANCE?timeframe=1D')
      if (screen === 'board') await page.goto('/demo/board')
      if (screen === 'backtest') {
        await page.goto('/demo/stats')
        const replay = page.locator('#historical-backtest')
        await replay.getByRole('combobox', { name: 'Stock', exact: true }).selectOption('RELIANCE')
        await replay.getByRole('button', { name: 'Run backtest' }).click()
        await expect(replay.getByText(/[1-9]\d* touch markers/)).toBeVisible()
      }
      const chart = page.locator('.dark-chart').first()
      await chart.scrollIntoViewIfNeeded()
      await expect(chart.locator('canvas').first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const screenshot = screen === 'board' ? page :
        page.locator(screen === 'symbol' ? '.stock-plot-card' : '#historical-backtest')
      await screenshot.screenshot({ path: folder + phase + '-' + screen + '.jpg', quality: 86, animations: 'disabled' })
    })
  }
})
