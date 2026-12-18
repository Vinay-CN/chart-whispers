import { expect, test } from '@playwright/test'

test('the status tabs, row chart links and symbol shortcut compose with the demo workspace', async ({ page }) => {
  await page.goto('/demo/dashboard')
  await expect(page.getByRole('heading', { name: 'Near your levels' })).toBeVisible()
  const support = page.getByRole('group', { name: 'Level status' }).getByRole('button', { name: /^Near support/ })
  await expect(support).toHaveText(/3/)
  await support.click()
  await expect(page.getByTestId(/^symbol-/)).toHaveCount(3)
  await expect(support).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('symbol-RELIANCE').getByRole('link').click()
  await expect(page).toHaveURL(/\/demo\/chart\/RELIANCE\?timeframe=15m$/)
  await page.keyboard.press('/')
  const search = page.getByRole('dialog', { name: 'Search symbols' })
  await expect(search.getByRole('textbox')).toBeFocused()
  await search.getByRole('textbox').fill('BANKNIFTY')
  await search.getByRole('link', { name: /BANKNIFTY/ }).click()
  await expect(page.getByRole('heading', { name: 'BANKNIFTY', exact: true })).toBeVisible()
})

test('mobile shows two indices and opens the filters as a bottom sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo/dashboard')
  await expect(page.locator('.market-index:visible')).toHaveCount(2)
  await expect(page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Watch Board' })).toBeVisible()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  const filter = page.getByRole('dialog', { name: 'Filters' })
  await expect(filter).toBeVisible()
  const box = await filter.boundingBox()
  expect(box && Math.round(box.y + box.height)).toBe(844)
  await filter.getByRole('combobox', { name: 'Status' }).selectOption('near_resistance')
  await filter.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: /^Resistance/ })).toHaveAttribute('aria-pressed', 'true')
})

test.describe('approved mockup captures', () => {
  test.use({ deviceScaleFactor: 2 })
  test.skip(process.env.REDESIGN_SCREENSHOTS !== '1', 'Run with REDESIGN_SCREENSHOTS=1 to update the comparison captures.')

  for (const [file, route, width, height] of [
    ['dashboard-desktop', 'dashboard', 1440, 1080],
    ['watchboard-desktop', 'board', 1440, 1080],
    ['dashboard-mobile', 'dashboard', 390, 844],
  ] as const) {
    test(file, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/demo/' + route)
      await expect(page.locator('.market-index').first()).toContainText(/\d+\.\d{2}/)
      if (route === 'dashboard') {
        await expect(page.getByTestId('symbol-RELIANCE').getByTestId('ltp')).toHaveText(/₹[\d,]+\.\d{2}/)
      } else {
        await expect(page.getByRole('heading', { name: 'Morning watch' })).toBeVisible()
        await expect(page.getByTestId('watch-chart')).toHaveCount(8)
        for (const chart of await page.getByTestId('watch-chart').all()) {
          await chart.scrollIntoViewIfNeeded()
          await expect(chart.locator('canvas').first()).toBeVisible()
        }
        await page.evaluate(() => window.scrollTo(0, 0))
      }
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: 'docs/evidence/screenshots/redesign/' + file + '.png', animations: 'disabled' })
    })
  }
})
