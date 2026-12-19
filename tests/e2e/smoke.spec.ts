import { expect, test } from '@playwright/test'

test('homepage opens the seeded demo dashboard and shows navigation for built pages', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Keep your chart levels in sight.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', '/login')
  const navigation = page.getByRole('navigation', { name: 'Workspace' })
  await expect(navigation.getByRole('link')).toHaveCount(5)
  for (const pageName of ['Dashboard', 'Watch Board', 'Levels', 'Stats', 'Alerts']) {
    await expect(navigation.getByRole('link', { name: pageName, exact: true })).toBeVisible()
  }
  if (process.env.PLAYWRIGHT_EVIDENCE === '1') await page.screenshot({ path: 'test-results/home-navigation.png' })
  await page.getByRole('link', { name: 'Try demo mode' }).click()
  await expect(page).toHaveURL(/\/demo\/dashboard$/)
  await expect(page.getByRole('heading', { name: 'Near your levels' })).toBeVisible()
  await expect(page.getByText('Demo prices', { exact: false }).first()).toBeVisible()
  await expect(page.getByTestId(/^symbol-/)).toHaveCount(8)
  const reliance = page.getByTestId('symbol-RELIANCE')
  await expect(reliance).toContainText('S1')
  await expect(reliance.getByTestId('distance')).toHaveText(/^\d+\.\d{2}%$/)
  await expect(navigation.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
  await navigation.getByRole('link', { name: 'Levels' }).click()
  await expect(navigation.getByRole('link', { name: 'Levels' })).toHaveAttribute('aria-current', 'page')
  await navigation.getByRole('link', { name: 'Watch Board' }).click()
  await expect(page.getByRole('heading', { name: 'Morning watch' })).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Watch Board' })).toHaveAttribute('aria-current', 'page')
  await page.goto('/login')
  await expect(navigation.getByRole('link')).toHaveCount(5)
  for (const pageName of ['Dashboard', 'Watch Board', 'Levels', 'Stats', 'Alerts']) {
    await expect(navigation.getByRole('link', { name: pageName, exact: true })).toBeVisible()
  }
  await navigation.getByRole('link', { name: 'Alerts' }).click()
  await expect(page.getByRole('heading', { name: 'Alerts' })).toBeVisible()
})

test('live market endpoints and diagnostics require a signed-in account', async ({ page, request }) => {
  const body = { series: ['RELIANCE:1D'], quotesOnly: true }
  expect((await request.post('/api/market', { data: { ...body, demo: false } })).status()).toBe(401)
  expect((await request.get('/api/market-stream?symbol=RELIANCE')).status()).toBe(401)
  const demo = await request.post('/api/market', { data: { ...body, demo: true } })
  expect(await demo.json()).toMatchObject({ provider: 'mock', quotes: { RELIANCE: { price: expect.any(Number) } } })
  await page.goto('/status')
  await expect(page).toHaveURL(/\/login$/)
})
