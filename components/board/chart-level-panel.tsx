'use client'

import { useState } from 'react'
import { timeframeLabel, type Instrument, type SavedLevel } from '../../lib/workspace/model'
import { LevelEditor } from '../level-editor'
import { LevelJournal, type LevelJournalData } from '../level-journal'
import { LevelLadder, levelPrice } from '../level-ladder'

export type ChartLevelActions = {
  catalog: Instrument[]
  busy: boolean
  persist: (levels: SavedLevel[]) => Promise<void>
  remove: (id: string) => Promise<void>
  run: (action: () => Promise<void>) => Promise<boolean>
  journal: LevelJournalData
}

export function ChartLevelPanel({ levels, active, at, price, catalog, busy, persist, remove, run, journal }: ChartLevelActions & {
  levels: SavedLevel[]; active: SavedLevel[]; at: number; price?: number
}) {
  const [editing, setEditing] = useState<string | null>(null)
  return <div className="chart-my-levels">
    <LevelLadder levels={active} at={at} price={price} />
    {!levels.length && <p className="muted">No saved levels for this symbol.</p>}
    <ul className="chart-level-list">{levels.map(level => {
      const role = level.kind === 'trendline' ? level.trend_role : level.kind
      return <li id={'level-' + level.id} tabIndex={-1} key={level.id} data-testid="chart-level" className={level.active ? '' : 'chart-level-inactive'}>
        <div className="chart-level-name">
          <strong className={'tone-' + role}>{level.label}</strong>
          <strong>{levelPrice(level, at)}</strong>
          <span className="chip">{timeframeLabel(level.timeframe)}</span>
        </div>
        <small>{level.kind === 'trendline' ? 'Trendline · ' + role : level.low === level.high ? role : role + ' zone'}
          {level.lastReviewedAt && <> · Reviewed <time dateTime={level.lastReviewedAt}>
            {new Date(level.lastReviewedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
          </time></>}
        </small>
        {level.notes && <p className="chart-level-note">{level.notes}</p>}
        <div className="actions">
          <label className="check"><input type="checkbox" checked={level.active} disabled={busy}
            onChange={event => {
              const active = event.target.checked
              void run(() => persist([{ ...level, active }]))
            }} />Active</label>
          <button type="button" disabled={busy} onClick={() => setEditing(level.id)}>Edit</button>
          <button type="button" disabled={busy} onClick={() => void run(() => persist([{ ...level, lastReviewedAt: new Date().toISOString() }]))}>Mark reviewed</button>
          <button type="button" className="danger" disabled={busy} onClick={() => {
            if (window.confirm('Delete ' + level.symbol + ' ' + level.label + '?')) void run(() => remove(level.id))
          }}>Delete</button>
        </div>
        {editing === level.id && <LevelEditor key={level.id} catalog={catalog} editing={level} busy={busy}
          cancel={() => setEditing(null)} save={async saved => {
            if (await run(() => persist([saved]))) setEditing(null)
          }} />}
        <LevelJournal levelId={level.id} {...{ journal, busy, run }} />
      </li>
    })}</ul>
  </div>
}
