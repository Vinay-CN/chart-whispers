'use client'

import { useState } from 'react'
import { exportLevels, importLevels } from '../lib/workspace/csv'
import { timeframeLabel, timeframes, type Instrument, type SavedLevel, type Template } from '../lib/workspace/model'
import { LevelJournal, type LevelJournalData } from './level-journal'
import { LevelEditor } from './level-editor'
import { SymbolPicker } from './symbol-picker'
import { useNoMotion } from './ui-motion'

import { ScreenshotImport } from './screenshot-import'
import { LevelTabs } from './review/tabs'

export function Levels({ levels, templates, catalog, add, busy, persist, remove, saveTemplate, run, journal, demo }: {
  demo: boolean
  levels: SavedLevel[]; templates: Template[]; catalog: Instrument[]; add: boolean; busy: boolean
  persist: (levels: SavedLevel[]) => Promise<void>; remove: (id: string) => Promise<void>
  journal: LevelJournalData
  saveTemplate: (template: Template) => Promise<void>; run: (action: () => Promise<void>) => Promise<boolean>
}) {
  const [editing, setEditing] = useState<SavedLevel | 'new' | null>(add ? 'new' : null)
  const [screenshot, setScreenshot] = useState(false)
  const [query, setQuery] = useState('')
  const [copy, setCopy] = useState<SavedLevel | null>(null)
  const [templateActions, setTemplateActions] = useState(false)
  const scrollBehavior = useNoMotion() ? 'instant' : 'smooth'
  const shown = levels.filter(row => (row.symbol + ' ' + row.label + ' ' + row.tags.join(' ')).toLowerCase().includes(query.toLowerCase()))
  function download() {
    const href = URL.createObjectURL(new Blob([exportLevels(levels)], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = 'chart-whispers-levels.csv'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  return <section className="stack">
    <LevelTabs demo={demo} />
    <div className="page-head"><div><h1>Levels</h1><p>{levels.length} saved levels</p></div>
      <button className="primary" onClick={() => setEditing('new')}>Add level</button></div>
    {editing && <LevelEditor key={editing === 'new' ? 'new' : editing.id} catalog={catalog}
      editing={editing === 'new' ? undefined : editing} busy={busy} cancel={() => setEditing(null)}
      save={async level => { if (await run(() => persist([level]))) setEditing(null) }} />}
    {screenshot && <ScreenshotImport catalog={catalog} busy={busy} close={() => setScreenshot(false)}
      save={levels => run(() => persist(levels))} />}
    <div className="panel actions">
      <button type="button" aria-expanded={screenshot} onClick={() => setScreenshot(!screenshot)}>Import screenshot</button>
      <input aria-label="Search saved levels" placeholder="Search saved levels" value={query} onChange={e => setQuery(e.target.value)} />
      <button disabled={!levels.length} onClick={download}>Export CSV</button>
      <label className="button file">Import CSV<input type="file" accept=".csv,text/csv" aria-label="Import CSV" disabled={busy}
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void run(async () => {
            if (file.size > 1_000_000) throw new Error('Choose a CSV smaller than 1 MB.')
            await persist(importLevels(await file.text(), catalog))
          })
        }} /></label>
      <button aria-expanded={templateActions} onClick={() => setTemplateActions(!templateActions)}>Templates</button>
    </div>
    {templateActions && <div className="panel form-grid">
      <form className="stack" onSubmit={e => {
        e.preventDefault()
        const fields = new FormData(e.currentTarget)
        const entries = levels.filter(level => level.symbol === fields.get('source'))
        const name = String(fields.get('name')).trim()
        void run(async () => {
          if (!name || !entries.length) throw new Error('Choose a name and a symbol with levels.')
          if (templates.some(template => template.name === name)) throw new Error('That template name is already in use.')
          await saveTemplate({ id: crypto.randomUUID(), name, levels: entries })
        })
      }}>
        <h2>Save template</h2>
        <label>Source symbol<select name="source" required>
          {[...new Set(levels.map(level => level.symbol))].sort().map(symbol => <option key={symbol}>{symbol}</option>)}
        </select></label>
        <label>Template name<input name="name" maxLength={80} required /></label><button disabled={busy || !levels.length}>Save template</button>
      </form>
      <form className="stack" onSubmit={e => {
        e.preventDefault()
        const fields = new FormData(e.currentTarget)
        const template = templates.find(template => template.id === fields.get('template'))
        if (template) void run(() => persist(template.levels.map(level => ({
          ...level, id: crypto.randomUUID(), symbol: String(fields.get('target')).trim().toUpperCase(), lastReviewedAt: null,
        }))))
      }}>
        <h2>Apply template</h2>
        <label>Template<select name="template" required>{templates.map(template => <option value={template.id} key={template.id}>{template.name}</option>)}</select></label>
        <SymbolPicker catalog={catalog} name="target" /><button disabled={busy || !templates.length}>Apply template</button>
      </form>
    </div>}
    {copy && <form className="panel actions" onSubmit={e => {
      e.preventDefault()
      const timeframe = new FormData(e.currentTarget).get('timeframe') as SavedLevel['timeframe']
      void run(() => persist([{ ...copy, id: crypto.randomUUID(), timeframe, sourceTimeframe: copy.timeframe, lastReviewedAt: null }]))
        .then(ok => { if (ok) setCopy(null) })
    }}>
      <label>Copy {copy.label} to timeframe<select name="timeframe">
        {timeframes.filter(tf => tf !== timeframeLabel(copy.timeframe)).map(tf => <option key={tf}>{tf}</option>)}</select></label>
      <button disabled={busy}>Copy level</button><button type="button" onClick={() => setCopy(null)}>Cancel copy</button>
    </form>}
    {!shown.length && <p className="panel">No saved levels match.</p>}
    <div className="level-list">{shown.map(level => <article key={level.id} className="panel stack">
      <div className="page-head"><h2>{level.symbol} <span className="muted">· {level.label}</span></h2>
        <span className="chip">{timeframeLabel(level.timeframe)}</span></div>
      <p>{level.kind === 'trendline' ? 'Trendline · ' + level.trend_role + ' · ₹' + level.p1 + ' → ₹' + level.p2 :
        level.kind + ' · ₹' + level.low + (level.high !== level.low ? '–₹' + level.high : '')}</p>
      {level.notes && <p className="muted">{level.notes}</p>}
      {level.tags.length > 0 && <div className="actions">{level.tags.map((tag, i) => <span key={i} className="chip">{tag}</span>)}</div>}
      {level.lastReviewedAt && <small>Reviewed {new Date(level.lastReviewedAt).toLocaleDateString('en-IN')}</small>}
      <div className="actions">
        <label className="check"><input type="checkbox" checked={level.active} disabled={busy}
          onChange={e => { const active = e.target.checked; void run(() => persist([{ ...level, active }])) }} />Active</label>
        <button disabled={busy} onClick={() => { setEditing(level); window.scrollTo({ top: 0, behavior: scrollBehavior }) }}>Edit</button>
        <button disabled={busy} onClick={() => { setCopy(level); window.scrollTo({ top: 0, behavior: scrollBehavior }) }}>Copy</button>
        <button disabled={busy} onClick={() => void run(() => persist([{ ...level, lastReviewedAt: new Date().toISOString() }]))}>Mark reviewed</button>
        <button disabled={busy} className="danger" onClick={() => {
          if (window.confirm('Delete ' + level.symbol + ' ' + level.label + '?')) void run(() => remove(level.id))
        }}>Delete</button>
      </div>
      <LevelJournal levelId={level.id} {...{ journal, busy, run }} />
    </article>)}</div>
  </section>
}
