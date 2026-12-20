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

test('a replacement grid staggers mounted cards and skips fades with reduced motion', async ({ page }) => {
  await page.goto('/demo/board')
  await expect(page.getByTestId('watch-chart')).toHaveCount(8)
  const result = await page.getByRole('button', { name: '2×2', exact: true }).evaluate(button => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const delays = new Set<number>()
    const started = performance.now()
    if (button instanceof HTMLButtonElement) button.click()
    return new Promise<{ reduced: boolean; delays: number[] }>(resolve => {
      function sample() {
        for (const card of document.querySelectorAll('.board-tile')) {
          for (const animation of card.getAnimations()) {
            const delay = animation.effect?.getTiming().delay
            if (delay !== undefined) delays.add(delay)
          }
        }
        if (performance.now() - started > 450) resolve({ reduced, delays: [...delays] })
        else requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
  })
  await expect(page.getByTestId('watch-chart')).toHaveCount(4)
  expect(result.delays).toEqual(result.reduced ? [] : [0, 30, 60, 90])
})

test('mobile chart sheet restores focus on Escape and passes focus to an adopted level', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo/chart/RELIANCE')
  const trigger = page.getByRole('button', { name: 'My levels', exact: true })
  const sheet = page.getByRole('dialog', { name: 'Chart levels' })
  await trigger.click()
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await sheet.getByRole('button', { name: 'References', exact: true }).click()
  await sheet.getByRole('button', { name: 'Adopt PDH as my level' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('dialog', { name: 'Add level' }).locator('input:focus,select:focus')).toHaveCount(1)
})

test('the first quote batch keeps the list anchored on desktop and mobile', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    let release!: () => void
    const wait = new Promise<void>(resolve => { release = resolve })
    await page.route('**/api/market', async route => {
      if (route.request().postDataJSON()?.scanOnly) await wait
      await route.continue()
    })
    await page.goto('/demo/dashboard')
    await page.evaluate(() => document.fonts.ready)
    const list = page.locator('.dashboard-list')
    await expect(list).toHaveAttribute('aria-busy', 'true')
    await expect(page.locator('.market-context')).toContainText('Market open')
    const before = await list.boundingBox()
    release()
    await expect(list).toHaveAttribute('aria-busy', 'false')
    expect(Math.abs((await list.boundingBox())!.y - before!.y)).toBeLessThan(2)
    await page.unroute('**/api/market')
  }
})
