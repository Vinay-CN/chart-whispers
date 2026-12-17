'use client'

import { useSyncExternalStore } from 'react'
import GridLayout, { useContainerWidth, type Layout } from 'react-grid-layout'
import { layoutFor, type Preset } from '../../lib/workspace/board'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'

const mobileQuery = '(max-width: 767px)'
const isMobile = () => matchMedia(mobileQuery).matches
function subscribe(listener: () => void) {
  const media = matchMedia(mobileQuery)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}

export function BoardGrid({ symbols, preset, saved, save, children }: {
  symbols: string[]; preset: Preset; saved?: Layout; save: (layout: Layout) => void
  children: (symbol: string) => React.ReactNode
}) {
  const mobile = useSyncExternalStore(subscribe, isMobile, () => false)
  const { width, containerRef, mounted } = useContainerWidth()
  const layout = layoutFor(symbols, preset, saved)
  const ordered = [...layout].sort((a, b) => a.y - b.y || a.x - b.x || a.i.localeCompare(b.i))
  return <div ref={containerRef}>
    {mobile ? <div className="board-mobile" aria-label="Swipe through charts">
      {ordered.map(item => <div className="board-mobile-tile" key={item.i}>{children(item.i)}</div>)}
    </div> : mounted && width > 0 ? <GridLayout width={width} layout={layout}
      gridConfig={{ cols: 12, rowHeight: 57, margin: [10, 10], containerPadding: [0, 0] }}
      dragConfig={{ handle: '.board-grip', cancel: 'a,button,summary' }}
      resizeConfig={{ handles: ['ne', 'nw', 'se', 'sw'] }}
      onDragStop={items => save(items)}
      onResizeStop={items => save(items)}
      className="board-grid">
      {ordered.map(item => <div key={item.i} data-testid={'tile-' + item.i}
        data-position={item.x + ',' + item.y} data-size={item.w + ',' + item.h}>{children(item.i)}</div>)}
    </GridLayout> : <div className="board-reserve" />}
  </div>
}
