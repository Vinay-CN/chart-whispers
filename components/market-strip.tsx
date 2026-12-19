'use client'

import { acceptQuote, marketOpen } from '../lib/core'
import { toCoreQuote } from '../lib/providers/types'
import { formatChange, formatNumber, marketTone } from './market-format'
import { useMarket } from './use-market'
import { FlashPrice } from './ui-motion'

const indices = [
  ['NIFTY', 'NIFTY 50'], ['BANKNIFTY', 'BANK NIFTY'],
  ['FINNIFTY', 'FIN NIFTY'], ['MIDCPNIFTY', 'MIDCAP SELECT'],
] as const
const indexSeries = indices.map(([symbol]) => symbol + ':1D')
const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

export function MarketStrip({ demo }: { demo: boolean }) {
  const { market, now } = useMarket(demo, indexSeries, 'quotes')
  return <div className="market-strip"><div className="market-strip-inner" aria-label="Market indices">
    {indices.map(([symbol, name]) => {
      const quote = market?.quotes[symbol]
      const accepted = quote && acceptQuote(toCoreQuote(quote), now, undefined, market?.calendar)
      const change = accepted && quote.previousClose && quote.previousClose > 0
        ? (accepted.price / quote.previousClose - 1) * 100 : undefined
      const price = accepted?.price ?? market?.closedPrices?.[symbol]?.price
      return <div className="market-index" key={symbol}>
        <span className="market-index-name">{name}</span>
        <FlashPrice price={price} live={!!accepted}>{price === undefined ? '—' : formatNumber(price)}</FlashPrice>
        {change !== undefined && <span className={'market-' + marketTone(change)}>{formatChange(change)}</span>}
      </div>
    })}
    <div className="market-context">
      {demo || market?.provider === 'mock' ? 'Demo prices' : market?.provider === 'angel' ? 'Live · Angel One' : 'Connecting…'}
      {market?.lastTickAt && !demo ? <> · <time dateTime={new Date(market.lastTickAt).toISOString()}>{time.format(market.lastTickAt)}</time></> : null}
      {now > 0 && <> · <span className={market?.isOpen ?? marketOpen(now) ? 'market-up' : 'chip'}>
        {(market?.isOpen ?? marketOpen(now)) ? 'Market open' : 'Market closed'}
      </span>{demo && <> · <time dateTime={new Date(now).toISOString()}>{time.format(now)} IST</time></>}</>}
      {market?.warnings?.map(warning => <small key={warning}>{warning}</small>)}
    </div>
  </div></div>
}
