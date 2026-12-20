import { test, expect } from '@playwright/test'

test('help and search shortcuts stay out of text fields and open dialogs', async ({ page }) => {
  await page.goto('/demo/levels')
  const input = page.getByLabel('Search saved levels')
  await input.fill('check')
  await input.pressSequentially('?/')
  await expect(input).toHaveValue('check?/')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await input.press('Tab')
  await page.keyboard.press('Shift+Slash')
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(help).toContainText('Next page')
  await page.keyboard.press('/')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
})
