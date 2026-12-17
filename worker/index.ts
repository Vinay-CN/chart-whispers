import { createPriceProvider } from '../lib/providers'

createPriceProvider().then(() => {
  console.info('Alert worker price provider is ready.')
}).catch(() => {
  console.error('Could not initialize the price provider. Check PRICE_PROVIDER and its server configuration.')
  process.exitCode = 1
})
