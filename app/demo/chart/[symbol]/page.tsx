import { WorkspacePage } from '../../../../components/workspace-page'

export default async function Page({ params, searchParams }: {
  params: Promise<{ symbol: string }>; searchParams: Promise<{ timeframe?: string }>
}) {
  const { symbol } = await params
  const { timeframe } = await searchParams
  return <WorkspacePage demo={true} screen="chart" symbol={symbol.toUpperCase()} timeframe={timeframe} />
}
