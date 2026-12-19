import { useEffect, useRef, useState } from 'react'
import { parseReview, reviewChanges, reviewPrice, type ReviewChange, type ReviewRow, type ReviewValues } from '../../lib/core/review'
import type { PasteOrigin } from './grid'

export type Preview = {
  rows: ReviewRow[]
  text?: string
  origin?: PasteOrigin
  edits?: ReviewValues
  sector?: string
}

export function ReviewPreview({ preview, save, close, busy, error }: {
  preview: Preview; save: (changes: ReviewChange[]) => void; close: () => void; busy: boolean; error: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState(preview.text ?? '')
  const { rows, origin, edits, sector } = preview
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  let changes: ReviewChange[] = []
  let invalid = ''
  let count = 0
  try {
    const values = edits ?? (text.trim() ? parseReview(text, rows, origin) : {})
    count = Object.keys(values).length
    changes = reviewChanges(rows, values)
  } catch (error) {
    invalid = error instanceof Error ? error.message : 'Check your prices.'
  }
  const diff = changes.filter(change => change.previous?.low !== change.low || change.previous.high !== change.high)
  const frame = rows[0]?.timeframe
  return <dialog ref={dialog} className="review-dialog" aria-labelledby="review-preview-title"
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <div className="stack">
      <div className="page-head"><h2 id="review-preview-title">{sector ? 'Mark sector unchanged' : edits ? 'Check edits' : 'Paste levels'}</h2>
        <button onClick={close} disabled={busy}>Cancel</button></div>
      {!edits && <label>
        <span>{frame} · Symbol, S1, S2, R1, R2</span>
        <textarea rows={4} autoFocus spellCheck={false} disabled={busy} value={text} onChange={event => setText(event.target.value)}
          aria-label="Paste prices" placeholder={'RELIANCE  1400  1385  1450  1475\nINFY S1: 1500–1510  R1: 1570'} />
        <small>{origin ? 'Prices start at the selected cell.' : 'Paste a sheet, CSV or named prices.'} Blank cells keep existing levels.</small>
      </label>}
      {invalid && <p className="review-error" role="alert">{invalid}</p>}
      {!!changes.length && <>
        <div><h3>{sector ? sector + ' · ' : ''}{count} {count === 1 ? 'symbol' : 'symbols'} · {diff.length} price changes</h3>
          <p className="muted">All active {frame} levels on these symbols will be marked reviewed.</p></div>
        <div className="review-diff">
          <table><thead><tr><th>Level</th><th>Before</th><th>After</th></tr></thead>
            <tbody>{changes.map(change =>
              <tr key={change.previous?.id ?? change.symbol + ':' + change.label}>
                <th>{change.symbol} {change.label}</th>
                <td>{change.previous ? reviewPrice(change.previous) : 'New'}</td>
                <td>{change.low === change.previous?.low && change.high === change.previous.high
                  ? <span className="muted">Unchanged</span> : <strong>{reviewPrice(change)}</strong>}</td>
              </tr>)}</tbody></table>
        </div>
      </>}
      {error && <p role="alert" className="review-error">{error}</p>}
      <button className="primary" disabled={busy || !changes.length} onClick={() => save(changes)}>
        {busy ? 'Saving…' : sector ? 'Confirm unchanged' : 'Save & review'}</button>
    </div>
  </dialog>
}
