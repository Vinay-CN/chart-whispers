import { test, expect } from '@playwright/test'

test('quote updates replace the displayed number and tint only when motion is enabled', async ({ page }) => {
  let scans = 0
  await page.route('**/api/market', async route => {
    if (!route.request().postDataJSON()?.scanOnly) return route.continue()
    const response = await route.fetch()
    const snapshot = await response.json()
    scans++
    if (scans === 2) snapshot.quotes.RELIANCE.price *= 1.1
    snapshot.degraded = scans < 3
    await route.fulfill({ response, json: snapshot })
  })
  await page.goto('/demo/dashboard')
  const row = page.getByTestId('symbol-RELIANCE')
  await expect(row.getByTestId('distance')).toHaveText(/^\d+\.\d+%$/)
  const prices = await row.getByTestId('ltp').evaluate(node => new Promise<{
    values: string[]; colors: (string | undefined)[]; reduced: boolean
  }>((resolve, reject) => {
    const values = [node.textContent ?? '']
    const colors: (string | undefined)[] = []
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const observer = new MutationObserver(() => {
      const text = node.textContent ?? ''
      if (text === values.at(-1)) return
      values.push(text)
      colors.push(node.getAnimations().flatMap(animation =>
        animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : []).find(frame => frame.color)?.color as string | undefined)
      if (values.length === 3) {
        clearTimeout(timeout)
        observer.disconnect()
        resolve({ values, colors, reduced })
      }
    })
    observer.observe(node, { childList: true, characterData: true, subtree: true })
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Expected two price changes')) }, 9000)
  }))
  expect(prices.values[0]).not.toBe(prices.values[1])
  expect(prices.values[2]).toBe(prices.values[0])
  expect(prices.colors).toEqual(prices.reduced ? [undefined, undefined] : ['var(--up-ink)', 'var(--down-ink)'])
})

test('the filter drawer restores focus and leaves the selected layout ready to use', async ({ page }) => {
  await page.goto('/demo/dashboard')
  const filters = page.getByRole('button', { name: 'Filters', exact: true })
  await filters.click()
  const drawer = page.getByRole('dialog', { name: 'Filters' })
  await expect(drawer).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Done' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(drawer).not.toBeVisible()
  await expect(filters).toBeFocused()
  await page.getByRole('button', { name: /^Near support/ }).click()
  await expect(page.getByRole('button', { name: /^Near support/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('group', { name: 'Level status' }).locator('.tab-underline')).toHaveCount(1)
})
