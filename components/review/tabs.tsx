import './review.css'
import Link from 'next/link'

export function LevelTabs({ demo, review = false }: { demo: boolean; review?: boolean }) {
  const prefix = demo ? '/demo' : ''
  return <nav className="review-tabs" aria-label="Level tools">
    <Link href={prefix + '/levels'} aria-current={!review ? 'page' : undefined}>Saved levels</Link>
    <Link href={prefix + '/review'} aria-current={review ? 'page' : undefined}>Review</Link>
  </nav>
}
