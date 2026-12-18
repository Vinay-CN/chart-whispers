import { expect, test } from '@playwright/test'

const phase = process.env.UX_SCREENSHOTS
test.skip(phase !== 'before' && phase !== 'after', 'Run with UX_SCREENSHOTS=before or after to capture the evidence')

for (const screen of ['dashboard', 'board'] as const) {
  for (const device of ['desktop', 'mobile'] as const) {
    test('capture ' + screen + ' on ' + device, async ({ page }) => {
      await page.setViewportSize(device === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 1050 })
      await page.goto('/demo/' + screen)
      if (screen === 'dashboard') await expect(page.getByTestId('symbol-RELIANCE').getByTestId('distance')).toHaveText(/%/)
      else {
        const chart = page.getByTestId('watch-chart').first()
        await chart.scrollIntoViewIfNeeded()
        await expect(chart.locator('canvas').first()).toBeVisible()
        if (device === 'desktop') {
          for (const tile of await page.getByTestId('watch-chart').all()) {
            await tile.scrollIntoViewIfNeeded()
            await expect(tile.locator('canvas').first()).toBeVisible()
          }
        }
        await page.evaluate(() => window.scrollTo(0, 0))
      }
      await page.screenshot({ path: 'docs/evidence/screenshots/ux-before-after/' + phase + '-' + screen + '-' + device + '.png', fullPage: true })
    })
  }
}
