import { AngelOneProvider } from './angel-one-provider'
import { configuredMarket } from './market-config'
import { MockProvider } from './mock-provider'
import type { PriceProvider } from './types'

export type { Candle, OptionChain, PriceProvider, PriceQuote } from './types'
export { toCoreQuote } from './types'

export function createAngelProvider(env = process.env) {
  return AngelOneProvider.start({
    key: env.ANGEL_API_KEY ?? '', client: env.ANGEL_CLIENT_CODE ?? '',
    pin: env.ANGEL_PIN ?? '', secret: env.ANGEL_TOTP_SECRET ?? '',
  }, undefined, undefined, configuredMarket(env))
}

export async function createPriceProvider(env = process.env): Promise<PriceProvider> {
  switch (env.PRICE_PROVIDER || 'mock') {
    case 'mock': return new MockProvider()
    case 'angel': return createAngelProvider(env)
    default: throw new Error('PRICE_PROVIDER must be mock or angel')
  }
}
