'use client'

import { useId, useState } from 'react'
import type { Instrument } from '../lib/workspace/model'

export function SymbolPicker({ catalog, initial = '', name = 'symbol' }: {
  catalog: Instrument[]; initial?: string; name?: string
}) {
  const id = useId()
  const [query, setQuery] = useState(initial)
  return <div>
    <label>Symbol
      <input name={name} required list={id} value={query} onChange={e => setQuery(e.target.value)}
        autoComplete="off" placeholder="Search by symbol or company" />
    </label>
    <datalist id={id}>{catalog.map(row => <option key={row.symbol} value={row.symbol}>{row.name} · {row.type}</option>)}</datalist>
  </div>
}
