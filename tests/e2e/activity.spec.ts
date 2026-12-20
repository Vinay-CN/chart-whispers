import { test, expect } from '@playwright/test'

test('demo alert history carries through the same four Dashboard examples', async ({ page }) => {
  await page.goto('/demo/dashboard')
  const timeline = page.locator('.alert-timeline')
  await expect(timeline.getByRole('listitem')).toHaveCount(4)
  const levels = await timeline.locator('strong').allTextContents()
  await page.getByRole('link', { name: 'All alerts' }).click()
  await expect(page.getByText('Example alerts', { exact: true })).toBeVisible()
  await expect(page.locator('main li strong')).toHaveText(levels)
  await expect(page.locator('main li').first()).toContainText(/approaching/i)
  await expect(page.locator('main')).not.toContainText('unknown')
})
