import { expect, it } from 'vitest'
import { pixelPrice, horizontalRows } from '../../lib/core/screenshot'

it('maps two distinct pixel rows to prices, preserving either calibration order and rejecting invalid axes', () => {
  const a = { y: 10, price: 120 }, b = { y: 110, price: 100 }
  expect(pixelPrice(a, b, 35)).toBe(115)
  expect(pixelPrice(b, a, 35)).toBe(115)
  expect(pixelPrice(a, a, 35)).toBeNull()
  expect(pixelPrice(a, { ...b, price: 120 }, 35)).toBeNull()
  expect(pixelPrice(a, { ...b, price: -1 }, 35)).toBeNull()
  expect(pixelPrice(a, b, 610)).toBeNull()
})

it('groups both edges of long horizontal lines, ignoring short and diagonal strokes', () => {
  expect(horizontalRows([0,50,300,50, 10,53,400,53, 3,80,10,80, 0,10,450,50, 0,160,470,160], 500)).toEqual([51.5,160])
})
