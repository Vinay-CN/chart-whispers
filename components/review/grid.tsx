import { useRef, useState, type KeyboardEvent } from 'react'
import { reviewPrice, slots, type Slot, type ReviewRow, type ReviewValues } from '../../lib/core/review'

const height = 62
const overscan = 5
const visible = 12
export type PasteOrigin = { row: number; column: number }

export function ReviewGrid({ rows, values, edit, paste, speed, unchanged, disabled }: {
  rows: ReviewRow[]; values: ReviewValues; disabled: boolean
  edit: (symbol: string, slot: Slot, value: string) => void
  paste: (text: string, origin: PasteOrigin) => void
  speed: (symbol: string) => void
  unchanged: (row: ReviewRow) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const start = Math.max(0, Math.min(rows.length - visible, Math.floor(top / height)) - overscan)
  const windowRows = rows.slice(start, start + visible + overscan * 2)
  function navigate(event: KeyboardEvent<HTMLInputElement>, row: number, column: number) {
    const box = host.current
    if (!box || event.ctrlKey || event.metaKey || event.altKey) return
    const key = event.key
    if (key === 'Enter') row += event.shiftKey ? -1 : 1
    else if (key === 'ArrowDown') row++
    else if (key === 'ArrowUp') row--
    else if (key === 'Tab' || key === 'ArrowLeft' || key === 'ArrowRight') {
      const input = event.currentTarget
      const left = key === 'ArrowLeft'
      if (key !== 'Tab' && input.selectionStart === input.selectionEnd &&
        input.selectionStart !== (left ? 0 : input.value.length)) return
      column += left || (key === 'Tab' && event.shiftKey) ? -1 : 1
      if (column === slots.length) { column = 0; row++ }
      if (column === -1) { column = slots.length - 1; row-- }
    } else return
    if (row < 0 || row >= rows.length) return
    event.preventDefault()
    // Adjacent cells are mounted in the overscan window even when off-screen.
    const target = box.querySelector<HTMLInputElement>('[data-cell="' + row + '-' + column + '"]')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    target?.select()
  }

  return <div ref={host} className="review-grid" onScroll={event => setTop(event.currentTarget.scrollTop)}
    role="grid" aria-label="Daily levels" aria-rowcount={rows.length + 1} aria-colcount={6}>
    <div role="row" aria-rowindex={1} className="review-grid-row review-grid-head">
      <span role="columnheader">Symbol</span>
      {slots.map(slot => <span key={slot} role="columnheader" data-side={slot[0]}>{slot}</span>)}
      <span role="columnheader">Review</span>
    </div>
    <div role="rowgroup" style={{ height: rows.length * height, position: 'relative' }}>
      {windowRows.map((row, offset) => {
        const index = start + offset
        const { symbol, status } = row
        return <div className="review-grid-row" key={symbol} role="row" aria-rowindex={index + 2}
          style={{ height, top: index * height }}>
          <div role="rowheader">
            <button title={row.name} aria-label={'Speed review ' + symbol} disabled={disabled} onClick={() => speed(symbol)}>{symbol}</button>
            <small data-status={status}>{status === 'empty' ? 'New' : status === 'reviewed' ? 'Reviewed' : 'Carried over'}</small>
          </div>
          {slots.map((slot, column) => {
            const cell = row.cells[slot]
            const value = values[symbol]?.[slot]
            const locked = cell === 'locked'
            return <div role="gridcell" key={slot}>
              <input aria-label={symbol + ' ' + slot} data-cell={index + '-' + column} inputMode="decimal" autoComplete="off"
                readOnly={locked} disabled={disabled && !Object.keys(values).length} data-edited={value !== undefined}
                title={locked ? 'Multiple levels, trendline or role mismatch. Edit in Levels.' : 'Enter a price or range.'}
                placeholder="—" value={value ?? (locked ? 'See Levels' : cell ? reviewPrice(cell) : '')}
                onFocus={event => event.currentTarget.select()} onChange={event => edit(symbol, slot, event.target.value)}
                onKeyDown={event => navigate(event, index, column)}
                onPaste={event => {
                  const text = event.clipboardData.getData('text')
                  if (!/[\n\r\t;|]/.test(text) && !/[a-z]/i.test(text)) return
                  event.preventDefault()
                  paste(text, { row: index, column })
                }} />
            </div>
          })}
          <div role="gridcell"><button disabled={disabled || !row.levels.length || status === 'reviewed'}
            onClick={() => unchanged(row)}>{status === 'reviewed' ? 'Reviewed' : 'Unchanged'}</button></div>
        </div>
      })}
    </div>
  </div>
}
