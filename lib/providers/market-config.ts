import { session, type Calendar } from '../core'

export const marketTimezone = 'Asia/Kolkata'

export function configuredMarket(env: Record<string, string | undefined> = process.env): Calendar {
  // NSE date, candle and holiday rules use the exchange's timezone.
  const tz = env.MARKET_TZ?.trim() || marketTimezone
  if (![marketTimezone, 'Asia/Calcutta'].includes(tz)) throw new Error('MARKET_TZ must be Asia/Kolkata for NSE')
  const calendar = { open: env.MARKET_OPEN?.trim() || '09:15', close: env.MARKET_CLOSE?.trim() || '15:30' }
  session(Date.UTC(2026, 0, 5), calendar)
  return calendar
}
