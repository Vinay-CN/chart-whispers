import { acceptQuote, day, marketOpen, session, type Calendar } from '../core'
import { toCoreQuote, type PriceProvider, type PriceQuote } from './types'

export const scanPollMs = 5000
export const chartPollMs = 2000
type Quotes = Partial<Record<string, PriceQuote>>
type Close = { price: number; at: number }

export function previousCompletedClose(now: number, calendar?: Calendar) {
  for (let offset = 0; offset < 15; offset++) {
    const hours = session(now - offset * day, calendar)
    if (hours && hours.close < now) return hours.close
  }
  return undefined
}

export class LiveQuotes {
  private quotes = new Map<string, PriceQuote>()
  private requested = new Map<string, { chartUntil: number; until: number; requestedAt: number }>()
  private closeRetry = new Map<string, number>()
  private closes = new Map<string, Close>()
  private pending?: Promise<void>
  private closing?: Promise<void>
  private wake?: ReturnType<typeof setTimeout>
  lastTickAt?: number
  error?: string

  constructor(private readonly provider: PriceProvider, private readonly calendar: Calendar,
    private readonly now = Date.now, private readonly schedule = false) {}

  remember(symbol: string, quote: PriceQuote, streamed = false) {
    const current = this.quotes.get(symbol)
    if (!current || quote.timestamp >= current.timestamp) this.quotes.set(symbol, {
      ...quote, previousClose: quote.previousClose ?? current?.previousClose,
    })
    if (acceptQuote(toCoreQuote(quote), this.now(), undefined, this.calendar)) {
      const lease = this.requested.get(symbol)
      if (lease && streamed) lease.requestedAt = Math.max(lease.requestedAt, this.now())
      this.lastTickAt = Math.max(quote.timestamp, this.lastTickAt ?? 0)
    }
  }

  private dueAt(activity: { chartUntil: number; requestedAt: number }, now: number) {
    return activity.requestedAt + (activity.chartUntil >= now ? chartPollMs : scanPollMs)
  }

  private refresh() {
    this.pending ??= Promise.resolve().then(async () => {
      const now = this.now()
      if (!marketOpen(now, this.calendar)) return
      const due: string[] = []
      for (const [symbol, activity] of this.requested) {
        if (activity.until < now) this.requested.delete(symbol)
        else if (this.dueAt(activity, now) <= now) {
          activity.requestedAt = now
          due.push(symbol)
        }
      }
      if (!due.length) return
      try {
        const data = await this.provider.getLtp(due)
        for (const [symbol, quote] of Object.entries(data)) if (quote) this.remember(symbol, quote)
        this.error = Object.keys(data).length < due.length ? 'Some broker quotes are unavailable.' : undefined
      } catch {
        this.error = 'Broker quotes could not be refreshed.'
      }
    }).finally(() => {
      this.pending = undefined
      if (!this.schedule) return
      clearTimeout(this.wake)
      const now = this.now()
      if (!marketOpen(now, this.calendar)) return
      const ongoing = [...this.requested.values()].filter(entry => entry.until > now)
      if (!ongoing.length) return
      const delay = Math.max(100, Math.min(...ongoing.map(entry => this.dueAt(entry, now))) - now)
      this.wake = setTimeout(() => { void this.refresh() }, delay)
      this.wake.unref?.()
    })
    return this.pending
  }

  async read(symbols: readonly string[], chart = false): Promise<{ quotes: Quotes; closedPrices: Partial<Record<string, Close>> }> {
    const now = this.now()
    if (!marketOpen(now, this.calendar)) {
      const target = previousCompletedClose(now, this.calendar)
      if (target !== undefined) {
        // Pace historical closes. Additional symbols fill in subsequent reads.
        const due = symbols.filter(symbol => this.closes.get(symbol)?.at !== target && (this.closeRetry.get(symbol) ?? 0) <= now).slice(0, 3)
        if (due.length && !this.closing) this.closing = Promise.allSettled(due.map(async symbol => {
          this.closeRetry.set(symbol, now + 60_000)
          const bars = await this.provider.getCandles(symbol, '1D', new Date(target - day), new Date(now))
          const last = bars.find(bar => bar.complete && bar.closeAt === target)
          if (last) this.closes.set(symbol, { price: last.close, at: last.closeAt })
        })).then(results => {
          this.error = results.some(row => row.status === 'rejected') ? 'Some closing prices are unavailable.' : undefined
        }).finally(() => { this.closing = undefined })
        await this.closing
      }
      return { quotes: {}, closedPrices: Object.fromEntries(symbols.flatMap(symbol => {
        const close = this.closes.get(symbol)
        return close && close.at === target ? [[symbol, close]] : []
      })) }
    }
    for (const symbol of symbols) {
      const current = this.requested.get(symbol)
      this.requested.set(symbol, {
        chartUntil: chart ? now + 7000 : current?.chartUntil ?? -Infinity,
        until: now + 15_000,
        requestedAt: current?.requestedAt ?? -Infinity,
      })
    }
    await this.refresh()
    return { quotes: Object.fromEntries(symbols.flatMap(symbol => {
      const quote = this.quotes.get(symbol)
      return quote ? [[symbol, quote]] : []
    })), closedPrices: {} }
  }

  get cachedSymbols() { return new Set([...this.quotes.keys(), ...this.closes.keys()]).size }
}
