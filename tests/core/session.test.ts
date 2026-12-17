import { expect, it } from 'vitest'
import { sessionDate, marketOpen, nextPoll, acceptQuote } from '../../lib/core'
import { min, now, quote, time } from './fixtures'

it('C1/C2 uses IST calendar dates, inclusive hours, weekends, holidays and a closing poll', () => {
  const open = time(undefined, '09:15')
  const close = time(undefined, '15:30')
  expect(sessionDate(Date.parse('2026-12-16T18:30:00Z'))).toBe('2026-12-17')
  expect([open - 1, open, close, close + 1].map(t => marketOpen(t))).toEqual([false, true, true, false])
  const calendar = { open: '10:00', close: '11:00', holidays: ['2026-12-18'] }
  expect(marketOpen(open, calendar)).toBe(false)
  expect(marketOpen(now, calendar)).toBe(true)
  expect(marketOpen(time('2026-12-25'))).toBe(false)
  expect(marketOpen(time('2026-01-15'), { open: '09:00' })).toBe(false)
  expect(marketOpen(time('2026-12-25'), { holidays: [] })).toBe(true)
  for (const day of ['2026-12-18', '2026-12-19', '2026-12-20']) expect(marketOpen(time(day), calendar)).toBe(false)
  expect(nextPoll(close - 1000)).toBe(close)
  expect(nextPoll(close)).toBeNull()
  expect(nextPoll(open - 1)).toBeNull()
  expect(nextPoll(now)).toBe(now + min)
  expect(() => marketOpen(now, { open: '25:00' })).toThrow()
  expect(() => marketOpen(now, { close: '09:00' })).toThrow()
})
it('D1 prefers exchange time and never replaces a stale or invalid timestamp with fetch time', () => {
  const q = quote(100)
  expect(acceptQuote(q, now)).toEqual({ price: 100, at: now, source: 'fetch' })
  expect(acceptQuote({ ...q, exchangeAt: now - min }, now)).toEqual({ price: 100, at: now - min, source: 'exchange' })
  for (const exchangeAt of [now - min - 1, now + 1, NaN]) expect(acceptQuote({ ...q, exchangeAt }, now)).toBeNull()
  expect(acceptQuote(quote(100, time(undefined, '09:14')), time(undefined, '09:15'))).toBeNull()
  expect(acceptQuote(q, now, now)).toBeNull()
  expect(acceptQuote(q, now, now + 1)).toBeNull()
  expect(acceptQuote(q, now, undefined, { holidays: ['2026-12-17'] })).toBeNull()
  expect(acceptQuote(null, now)).toBeNull()
  expect(acceptQuote(quote(0), now)).toBeNull()
})
