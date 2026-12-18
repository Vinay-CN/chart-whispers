import { day, minute, positive, session, type Calendar, type Timeframe } from '../core'
import { intervalFor, istOffset, marketMidnight, monday, weekly } from './bars'
import { readSymbolUniverse, type Stock } from './catalog'
import { runtime, SmartApi, type Credentials, type Runtime } from './smart-api'
import type { Candle, OptionChain, PriceProvider, PriceQuote } from './types'

const masterUrl = 'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json'
const batchSize = 50
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
type Scrip = { name?: string; symbol?: string; token?: string; exch_seg?: string; instrumenttype?: string; expiry?: string; strike?: string }
type FullQuote = { symbolToken: string; ltp: number; close?: number; exchTradeTime?: string; exchFeedTime?: string; opnInterest?: number }
type QuoteBatch = { fetched?: FullQuote[] }
type Historical = [string, number, number, number, number, number]

function brokerTimestamp(input: string) {
  const match = /^(\d{2})-([a-z]{3})-(\d{4}) (\d{2}:\d{2}:\d{2})$/i.exec(input)
  if (!match) return /(?:Z|[+-]\d{2}:\d{2})$/i.test(input) ? Date.parse(input) : NaN
  const month = months.indexOf(match[2].toUpperCase())
  if (month < 0) return NaN
  return Date.parse(match[3] + '-' + String(month + 1).padStart(2, '0') + '-' + match[1] + 'T' + match[4] + '+05:30')
}

function requestTime(at: number) {
  return new Date(at + istOffset).toISOString().slice(0, 16).replace('T', ' ')
}

function compact(symbol: string) {
  return symbol.toUpperCase().replace(/[^A-Z0-9]/g, '')
}
const indexNames: Record<string, string> = {
  NIFTY: 'NIFTY50', BANKNIFTY: 'NIFTYBANK', FINNIFTY: 'NIFTYFINANCIALSERVICES',
  MIDCPNIFTY: 'NIFTYMIDCAPSELECT', NIFTYFPI: 'NIFTYFPI150', NIFTYNXT50: 'NIFTYNEXT50',
}

export class AngelOneProvider implements PriceProvider {
  private constructor(private readonly api: SmartApi, private readonly instruments: Map<string, string>,
    private readonly options: Scrip[], private readonly expiries: Map<string, string[]>,
    private readonly env: Runtime, private readonly calendar?: Calendar) {}

  static async start(credentials: Credentials, stocks: readonly Stock[] = readSymbolUniverse(),
    env = runtime, calendar?: Calendar) {
    if (!Object.values(credentials).every(value => value.trim())) throw new Error('Missing Angel One credentials')
    let master: unknown
    try {
      const response = await env.http(masterUrl, { signal: AbortSignal.timeout(45_000), cache: 'no-store' })
      if (!response.ok) throw new Error()
      master = await response.json()
    } catch {
      throw new Error('Could not load the Angel One public instrument master')
    }
    if (!Array.isArray(master)) throw new Error('Invalid Angel One instrument master')
    const cash = new Map<string, string>()
    const indices = new Map<string, string>()
    const options: Scrip[] = []
    const expiries = new Map<string, string[]>()
    for (const row of master as Scrip[]) {
      if (typeof row?.token !== 'string' || !/^\d+$/.test(row.token)) continue
      const exchange = row.exch_seg?.toUpperCase()
      if (exchange === 'NFO' && ['FUTSTK', 'FUTIDX'].includes(row.instrumenttype ?? '') && row.name) {
        const match = /^(\d{2})([A-Z]{3})(\d{4})$/.exec(row.expiry ?? '')
        if (match) {
          const month = months.indexOf(match[2])
          if (month >= 0) {
            const iso = match[3] + '-' + String(month + 1).padStart(2, '0') + '-' + match[1]
            expiries.set(row.name, [...(expiries.get(row.name) ?? []), iso])
          }
        }
      }
      if (exchange === 'NFO' && ['OPTSTK', 'OPTIDX'].includes(row.instrumenttype ?? '')) options.push(row)
      if (exchange !== 'NSE' && exchange !== 'NSE_CM') continue
      const symbol = row.symbol?.toUpperCase()
      if (symbol?.endsWith('-EQ')) cash.set(symbol.slice(0, -3), row.token)
      if (row.instrumenttype === 'AMXIDX') {
        if (symbol) indices.set(compact(symbol), row.token)
        if (row.name) indices.set(compact(row.name), row.token)
      }
    }
    const mappings = new Map<string, string>()
    for (const stock of stocks) {
      const token = stock.instrument_type === 'index'
        ? indices.get(compact(stock.symbol)) ?? indices.get(indexNames[stock.symbol])
        : cash.get(stock.symbol.toUpperCase())
      if (token) mappings.set(stock.symbol, token)
    }
    if (!mappings.size) throw new Error('No NSE instruments matched the symbol catalog')
    for (const dates of expiries.values()) dates.sort()
    return new AngelOneProvider(new SmartApi(credentials, env), mappings, options, expiries, env, calendar)
  }

  getExpiry(symbol: string) {
    const today = requestTime(this.env.now()).slice(0, 10)
    return this.expiries.get(symbol)?.find(expiry => expiry >= today)
  }

  private fetchBatch(exchange: 'NSE' | 'NFO', tokens: string[]) {
    return this.api.get<QuoteBatch>('quote', { mode: 'FULL', exchangeTokens: { [exchange]: tokens } })
  }

  async getLtp(symbols: readonly string[]): Promise<Partial<Record<string, PriceQuote>>> {
    const byToken = new Map<string, string[]>()
    for (const symbol of new Set(symbols)) {
      const token = this.instruments.get(symbol)
      if (token) byToken.set(token, [...(byToken.get(token) ?? []), symbol])
    }
    const tokens = [...byToken.keys()]
    const output: [string, PriceQuote][] = []
    let succeeded = false
    let failure: unknown
    for (let i = 0; i < tokens.length; i += batchSize) {
      const batch = tokens.slice(i, i + batchSize)
      let data: QuoteBatch
      try {
        data = await this.fetchBatch('NSE', batch)
        succeeded = true
      } catch (error) {
        failure = error
        continue
      }
      const fetchedAt = this.env.now()
      for (const row of data?.fetched ?? []) {
        if (!batch.includes(row.symbolToken) || !positive(row.ltp)) continue
        const source = row.exchTradeTime || row.exchFeedTime
        const timestamp = source ? brokerTimestamp(source) : fetchedAt
        if (!Number.isFinite(timestamp)) continue
        for (const symbol of byToken.get(row.symbolToken) ?? []) {
          output.push([symbol, {
            price: row.ltp, timestamp, quote_time_source: source ? 'exchange' : 'fetch',
            ...(row.close !== undefined && positive(row.close) ? { previousClose: row.close } : {}),
          }])
        }
      }
    }
    if (!succeeded && failure) throw failure
    return Object.fromEntries(output)
  }

  async getCandles(symbol: string, timeframe: Timeframe, from: Date, to: Date) {
    const token = this.instruments.get(symbol)
    const start = from.getTime()
    const through = Math.min(to.getTime(), this.env.now())
    if (!token || !Number.isFinite(start) || !Number.isFinite(through) || start > through) return []
    const interval = intervalFor(timeframe)
    const isWeekly = timeframe.toLowerCase() === '1w'
    const lower = isWeekly ? monday(start) : Math.floor((start - interval.span) / minute) * minute
    const candles = new Map<number, Candle>()
    for (let cursor = lower; cursor <= through;) {
      const end = Math.min(through, cursor + interval.days * day - minute)
      const rows = await this.api.get<Historical[] | null>('candles', {
        exchange: 'NSE', symboltoken: token, interval: interval.api,
        fromdate: requestTime(cursor), todate: requestTime(end),
      })
      for (const [timestamp, open, high, low, close, volume] of rows ?? []) {
        const at = brokerTimestamp(timestamp)
        if (!Number.isFinite(at) || ![open, high, low, close].every(positive)
          || low > Math.min(open, close) || high < Math.max(open, close)) continue
        const hours = session(at, this.calendar)
        if (!hours) continue
        const daily = interval.api === 'ONE_DAY'
        if (!daily && (at < hours.open || at >= hours.close)) continue
        const openAt = daily ? hours.open : at
        const closeAt = Math.min(openAt + interval.span, hours.close)
        if (closeAt > through || (!isWeekly && closeAt < start) || (isWeekly && marketMidnight(at) < lower)) continue
        candles.set(closeAt, { openAt, closeAt, open, high, low, close, volume, complete: true, timeframe })
      }
      cursor = end + minute
    }
    const sorted = [...candles.values()].sort((a, b) => a.closeAt - b.closeAt)
    return isWeekly ? weekly(sorted, start, through, this.calendar) : sorted
  }

  async getOptionChain(symbol: string, expiry: string): Promise<OptionChain> {
    const match = /^(\d{4})-(0[1-9]|1[0-2])-(\d\d)$/.exec(expiry)
    if (!match) return { status: 'unavailable', reason: 'Expected expiry as YYYY-MM-DD' }
    const masterExpiry = match[3] + months[Number(match[2]) - 1] + match[1]
    const contracts = new Map<string, { strike: number; side: 'call' | 'put' }>()
    for (const row of this.options) {
      if (row.name?.toUpperCase() !== symbol || row.expiry?.toUpperCase() !== masterExpiry) continue
      const suffix = row.symbol?.slice(-2).toUpperCase()
      const strike = Number(row.strike) / 100
      if (positive(strike) && row.token && (suffix === 'CE' || suffix === 'PE')) {
        contracts.set(row.token, { strike, side: suffix === 'CE' ? 'call' : 'put' })
      }
    }
    if (!contracts.size) return { status: 'not_supported', reason: 'SmartAPI lists no NFO option contracts for this symbol and expiry' }
    const tokens = [...contracts.keys()]
    const capturedAt = this.env.now()
    const strikes = new Map<number, { strike: number; call?: number; put?: number }>()
    for (let i = 0; i < tokens.length; i += batchSize) {
      const batch = tokens.slice(i, i + batchSize)
      const response = await this.fetchBatch('NFO', batch)
      const fetched = new Map((response?.fetched ?? []).map(row => [row.symbolToken, row.opnInterest]))
      for (const token of batch) {
        const oi = fetched.get(token)
        if (oi === undefined || !Number.isSafeInteger(oi) || oi < 0) {
          return { status: 'unavailable', reason: 'SmartAPI did not return OI for every listed contract' }
        }
        const { strike, side } = contracts.get(token)!
        const entry = strikes.get(strike) ?? { strike }
        entry[side] = oi
        strikes.set(strike, entry)
      }
    }
    return { status: 'ok', expiry, capturedAt, strikes: [...strikes.values()].sort((a, b) => a.strike - b.strike) }
  }
}
