import { rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { day, positive, sessionDate } from '../lib/core'
import { readSymbolUniverse } from '../lib/providers/catalog'
import { createAngelProvider } from '../lib/providers'
import { previousCompletedClose } from '../lib/providers/live-quotes'
import { configuredMarket } from '../lib/providers/market-config'

async function snapshot() {
  const now = Date.now()
  const target = previousCompletedClose(now, configuredMarket())
  if (!target) throw new Error('No completed NSE session was found.')
  const provider = await createAngelProvider()
  await provider.connect()
  const stocks = readSymbolUniverse()
  const rows: string[] = []
  for (const stock of stocks) {
    const bars = await provider.getCandles(stock.symbol, '1D', new Date(target - day), new Date(now)).catch(() => [])
    const close = bars.find(bar => bar.complete && bar.closeAt === target)
    if (close && positive(close.close)) rows.push('"' + stock.symbol.replaceAll('"', '""') + '",' + close.close)
  }
  if (!rows.length) throw new Error('No closing prices were returned. The existing snapshot was kept.')
  const file = join(process.cwd(), 'data/demo-price-snapshot.csv')
  const temporary = file + '.' + randomUUID()
  try {
    await writeFile(temporary, '# Angel One daily closes for NSE session ' + sessionDate(target) + '\nsymbol,price\n' + rows.join('\n') + '\n')
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
  console.info('Saved closes for ' + rows.length + '/' + stocks.length + ' symbols. Demo uses its bundled anchors for any missing symbols.')
}

snapshot().catch(() => {
  console.error('Price snapshot failed. Check the broker connection, credentials and market settings. The existing snapshot was kept.')
  process.exitCode = 1
})
