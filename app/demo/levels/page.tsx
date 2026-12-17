import { WorkspacePage } from '../../../components/workspace-page'

export default async function Page({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  return <WorkspacePage demo={true} screen="levels" add={(await searchParams).add === '1'} />
}
