import { test, expect } from '@playwright/test'

test('calibration, local OpenCV detection and manual selection save only approved lines', async ({ page }) => {
  await page.goto('/demo/levels')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 400
    const context = canvas.getContext('2d')!
    context.fillStyle = '#111'
    context.fillRect(0, 0, 800, 400)
    context.fillStyle = '#eee'
    context.fillRect(50, 100, 700, 3)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByRole('button', { name: 'Import screenshot' }).click()
  const form = page.locator('.shot-import')
  await form.locator('input[name="symbol"]').fill('RELIANCE')
  await form.getByLabel('Chart image').setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: Buffer.from(image,'base64') })
  const chart = form.locator('canvas')
  await expect(chart).toBeVisible()
  const bounds = (await chart.boundingBox())!
  for (const y of [.1, .9]) await chart.click({ position: { x: 15, y: bounds.height * y } })
  await form.getByLabel('Price at point 1').fill('1500')
  await form.getByLabel('Price at point 2').fill('1300')
  await form.getByRole('button', { name: 'Detect lines' }).click()
  const boxes = form.getByRole('checkbox')
  await expect(boxes).toHaveCount(1, { timeout: 15000 })
  await expect(boxes.first()).not.toBeChecked()
  await chart.click({ position: { x: 50, y: bounds.height * .5 } })
  await expect(boxes).toHaveCount(2)
  await boxes.last().check()
  await form.getByLabel('Label for line 2').selectOption('R2')
  await form.getByRole('button', { name: 'Save confirmed levels' }).click()
  await expect(form).toHaveCount(0)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chart-whispers:demo:v1')!).levels
    .filter((row: { tags: string[] }) => row.tags.includes('Screenshot')))
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ label: 'R2', kind: 'resistance', symbol: 'RELIANCE' })
  expect(Math.abs(saved[0].low - 1400)).toBeLessThan(1)
})
