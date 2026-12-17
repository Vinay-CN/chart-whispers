import { AngelOneProvider } from './angel-one-provider'
import { MockProvider } from './mock-provider'
import type { PriceProvider } from './types'

export type { Candle, OptionChain, PriceProvider, PriceQuote } from './types'
export { toCoreQuote } from './types'

export async function createPriceProvider(env = process.env): Promise<PriceProvider> {
  switch (env.PRICE_PROVIDER || 'mock') {
    case 'mock': return new MockProvider()
    case 'angel': return AngelOneProvider.start({
      key: env.ANGEL_API_KEY ?? '', client: env.ANGEL_CLIENT_CODE ?? '',
      pin: env.ANGEL_PIN ?? '', secret: env.ANGEL_TOTP_SECRET ?? '',
    })
    default: throw new Error('PRICE_PROVIDER must be mock or angel')
  }
}
