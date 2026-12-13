import { describe, expect, it } from 'vitest'
import { MockProvider, type Stock } from '../lib/providers/mock-provider'

const universe: Stock[] = [
  { symbol: 'AAA', name: 'A', sector: 'Energy', lot_size: 1, angel_token: '1' },
  { symbol: 'BBB', name: 'B', sector: 'Financials', lot_size: 1, angel_token: '2' },
]

describe('MockProvider', () => {
  it('generates deterministic LTP values for every requested universe symbol', async () => {
    const provider = new MockProvider(universe, 42)

    await expect(provider.getLtp(['AAA', 'BBB'])).resolves.toEqual(await provider.getLtp(['AAA', 'BBB']))
    await expect(provider.getLtp(['AAA', 'BBB'])).resolves.toHaveProperty('AAA')
    await expect(provider.getLtp(['AAA', 'BBB'])).resolves.toHaveProperty('BBB')
    await expect(provider.getLtp(['UNKNOWN'])).resolves.toEqual({})
  })
})
