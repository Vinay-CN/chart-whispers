'use client'

import { useState } from 'react'
import type { Instrument, SavedLevel } from '../lib/workspace/model'
import { timeframeLabel, timeframes } from '../lib/workspace/model'
import { SymbolPicker } from './symbol-picker'

const localIso = (at: number | undefined) => at === undefined ? '' :
  new Date(at + 330 * 60_000).toISOString().slice(0, 23)

export function LevelEditor({ catalog, editing, draft, compact = false, save, cancel, busy }: {
  catalog: Instrument[]; editing?: SavedLevel; draft?: SavedLevel; compact?: boolean; save: (level: SavedLevel) => Promise<void>; cancel: () => void; busy: boolean
}) {
  const values = editing ?? draft
  const [kind, setKind] = useState<SavedLevel['kind']>(values?.kind ?? 'support')
  const [preset, setPreset] = useState(values && ['S1', 'S2', 'R1', 'R2'].includes(values.label) ? values.label : 'custom')
  const [shape, setShape] = useState(values && values.low !== values.high ? 'zone' : 'single')
  return <form className="panel stack" onSubmit={async e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const text = (key: string) => String(fields.get(key) ?? '').trim()
    const low = Number(text('low'))
    await save({
      ...values, id: values?.id ?? crypto.randomUUID(), revision: values?.revision ?? 1,
      symbol: text('symbol').toUpperCase(), label: preset === 'custom' ? text('label') : preset, kind,
      timeframe: text('timeframe') as SavedLevel['timeframe'], low, high: shape === 'zone' ? Number(text('high')) : low,
      trend_role: kind === 'trendline' ? text('role') as SavedLevel['trend_role'] : null,
      t1: kind === 'trendline' ? Date.parse(text('t1') + '+05:30') : undefined,
      t2: kind === 'trendline' ? Date.parse(text('t2') + '+05:30') : undefined,
      p1: kind === 'trendline' ? Number(text('p1')) : undefined, p2: kind === 'trendline' ? Number(text('p2')) : undefined,
      active: compact ? values?.active ?? true : fields.has('active'),
      notes: compact ? values?.notes ?? '' : text('notes'),
      tags: compact ? values?.tags ?? [] : text('tags').split(',').map(tag => tag.trim()).filter(Boolean),
    })
  }}>
    <h2>{editing ? 'Edit level' : 'Add level'}</h2>
    <div className="form-grid">
      {compact && values ? <input type="hidden" name="symbol" value={values.symbol} /> :
        editing ? <label>Symbol<input name="symbol" value={editing.symbol} readOnly /></label> : <SymbolPicker catalog={catalog} />}
      <label>Preset<select value={preset} onChange={e => {
        const value = e.target.value
        setPreset(value)
        if (value !== 'custom' && kind !== 'trendline') setKind(value.startsWith('S') ? 'support' : 'resistance')
      }}><option value="custom">Custom</option>{['S1', 'S2', 'R1', 'R2'].map(x => <option key={x}>{x}</option>)}</select></label>
      {preset === 'custom' && <label>Label<input name="label" maxLength={80} required defaultValue={values?.label} /></label>}
      <label>Kind<select value={kind} onChange={e => setKind(e.target.value as SavedLevel['kind'])}>
        <option value="support">Support</option><option value="resistance">Resistance</option><option value="trendline">Trendline</option>
      </select></label>
      <label>Timeframe<select name="timeframe" defaultValue={timeframeLabel(values?.timeframe ?? '1D')}>
        {timeframes.map(tf => <option key={tf}>{tf}</option>)}</select></label>
      {kind === 'trendline' ? <>
        <label>Trend role<select name="role" defaultValue={values?.trend_role ?? 'support'}><option value="support">Support</option>
          <option value="resistance">Resistance</option></select></label>
        <label>First anchor time (IST)<input type="datetime-local" step="any" name="t1" required defaultValue={localIso(values?.t1)} /></label>
        <label>First anchor price<input type="number" step="any" name="p1" required defaultValue={values?.p1} /></label>
        <label>Second anchor time (IST)<input type="datetime-local" step="any" name="t2" required defaultValue={localIso(values?.t2)} /></label>
        <label>Second anchor price<input type="number" step="any" name="p2" required defaultValue={values?.p2} /></label>
      </> : <>
        <label>Price shape<select value={shape} onChange={e => setShape(e.target.value)}>
          <option value="single">Single price</option><option value="zone">Zone</option></select></label>
        <label>{shape === 'zone' ? 'Low price' : 'Price'}<input type="number" step="any" name="low" required defaultValue={values?.low} /></label>
        {shape === 'zone' && <label>High price<input type="number" name="high" step="any" required defaultValue={values && values.high !== values.low ? values.high : undefined} /></label>}
      </>}
      {!compact && <label>Tags<input name="tags" defaultValue={values?.tags.join(', ')} placeholder="Separate with commas" /></label>}
    </div>
    {compact ? values?.notes && <small>{values.notes}</small> : <>
      <label>Notes<textarea name="notes" defaultValue={values?.notes} rows={2} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={values?.active ?? true} />Active</label>
    </>}
    <div className="actions"><button className="primary" disabled={busy}>Save level</button>
      <button type="button" onClick={cancel}>Cancel</button></div>
  </form>
}
