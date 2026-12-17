'use client'

import { useState } from 'react'
import type { Instrument, SavedLevel } from '../lib/workspace/model'
import { timeframeLabel, timeframes } from '../lib/workspace/model'
import { SymbolPicker } from './symbol-picker'

const localIso = (at: number | undefined) => at === undefined ? '' :
  new Date(at + 330 * 60_000).toISOString().slice(0, 16)

export function LevelEditor({ catalog, editing, save, cancel, busy }: {
  catalog: Instrument[]; editing?: SavedLevel; save: (level: SavedLevel) => Promise<void>; cancel: () => void; busy: boolean
}) {
  const [kind, setKind] = useState<SavedLevel['kind']>(editing?.kind ?? 'support')
  const [preset, setPreset] = useState(editing && ['S1', 'S2', 'R1', 'R2'].includes(editing.label) ? editing.label : 'custom')
  const [shape, setShape] = useState(editing && editing.low !== editing.high ? 'zone' : 'single')
  return <form className="panel stack" onSubmit={async e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const text = (key: string) => String(fields.get(key) ?? '').trim()
    const low = Number(text('low'))
    await save({
      ...editing, id: editing?.id ?? crypto.randomUUID(), revision: editing?.revision ?? 1,
      symbol: text('symbol').toUpperCase(), label: preset === 'custom' ? text('label') : preset, kind,
      timeframe: text('timeframe') as SavedLevel['timeframe'], low, high: shape === 'zone' ? Number(text('high')) : low,
      trend_role: kind === 'trendline' ? text('role') as SavedLevel['trend_role'] : null,
      t1: kind === 'trendline' ? Date.parse(text('t1') + '+05:30') : undefined,
      t2: kind === 'trendline' ? Date.parse(text('t2') + '+05:30') : undefined,
      p1: kind === 'trendline' ? Number(text('p1')) : undefined, p2: kind === 'trendline' ? Number(text('p2')) : undefined,
      active: fields.has('active'), notes: text('notes'), tags: text('tags').split(',').map(tag => tag.trim()).filter(Boolean),
    })
  }}>
    <h2>{editing ? 'Edit level' : 'Add level'}</h2>
    <div className="form-grid">
      {editing ? <label>Symbol<input name="symbol" value={editing.symbol} readOnly /></label> :
        <SymbolPicker catalog={catalog} />}
      <label>Preset<select value={preset} onChange={e => {
        const value = e.target.value
        setPreset(value)
        if (value !== 'custom') setKind(value.startsWith('S') ? 'support' : 'resistance')
      }}><option value="custom">Custom</option>{['S1', 'S2', 'R1', 'R2'].map(x => <option key={x}>{x}</option>)}</select></label>
      {preset === 'custom' && <label>Label<input name="label" maxLength={80} required defaultValue={editing?.label} /></label>}
      <label>Kind<select value={kind} onChange={e => setKind(e.target.value as SavedLevel['kind'])}>
        <option value="support">Support</option><option value="resistance">Resistance</option><option value="trendline">Trendline</option>
      </select></label>
      <label>Timeframe<select name="timeframe" defaultValue={timeframeLabel(editing?.timeframe ?? '1D')}>
        {timeframes.map(tf => <option key={tf}>{tf}</option>)}</select></label>
      {kind === 'trendline' ? <>
        <label>Trend role<select name="role" defaultValue={editing?.trend_role ?? 'support'}><option value="support">Support</option>
          <option value="resistance">Resistance</option></select></label>
        <label>First anchor time (IST)<input type="datetime-local" name="t1" required defaultValue={localIso(editing?.t1)} /></label>
        <label>First anchor price<input type="number" step="any" name="p1" required defaultValue={editing?.p1} /></label>
        <label>Second anchor time (IST)<input type="datetime-local" name="t2" required defaultValue={localIso(editing?.t2)} /></label>
        <label>Second anchor price<input type="number" step="any" name="p2" required defaultValue={editing?.p2} /></label>
      </> : <>
        <label>Price shape<select value={shape} onChange={e => setShape(e.target.value)}>
          <option value="single">Single price</option><option value="zone">Zone</option></select></label>
        <label>{shape === 'zone' ? 'Low price' : 'Price'}<input type="number" step="any" name="low" required defaultValue={editing?.low} /></label>
        {shape === 'zone' && <label>High price<input type="number" name="high" step="any" required defaultValue={editing?.high} /></label>}
      </>}
      <label>Tags<input name="tags" defaultValue={editing?.tags.join(', ')} placeholder="Separate with commas" /></label>
    </div>
    <label>Notes<textarea name="notes" defaultValue={editing?.notes} rows={2} /></label>
    <label className="check"><input type="checkbox" name="active" defaultChecked={editing?.active ?? true} />Active</label>
    <div className="actions"><button className="primary" disabled={busy}>Save level</button>
      <button type="button" onClick={cancel}>Cancel</button></div>
  </form>
}
