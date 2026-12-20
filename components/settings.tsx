'use client'

import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { offlineKey } from '../lib/db/offline-levels'
import type { WorkspaceData } from '../lib/db/levels'
import type { Board } from '../lib/workspace/board'
import type { Activity } from '../lib/workspace/activity'
import type { StatsHistory } from '../lib/workspace/stats'

export function Settings({ database, userId, data, setData, busy, run, boards, activity, stats }: {
  database: SupabaseClient | null; userId?: string; data: WorkspaceData; setData: (data: WorkspaceData) => void
  busy: boolean; run: (fn: () => Promise<void>) => Promise<boolean>
  boards: Board[]; activity?: Activity; stats?: StatsHistory
}) {
  const [days, setDays] = useState(String(data.staleReviewDays ?? 14))
  const [mode, setMode] = useState(data.distanceMode)
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const disabled = busy || pending
  async function save() {
    const staleReviewDays = Number(days)
    if (!Number.isSafeInteger(staleReviewDays) || staleReviewDays < 1 || staleReviewDays > 2147483647) {
      throw new Error('Enter a positive whole number of days.')
    }
    if (database) {
      const result = await database.from('user_settings').upsert({ user_id: userId, distance_mode: mode, stale_review_days: staleReviewDays })
      if (result.error) throw new Error('Could not save settings. Try again.')
    }
    setData({ ...data, distanceMode: mode, staleReviewDays })
  }

  async function download() {
    setPending(true)
    try {
      const record = database ? await database.rpc('export_my_workspace').throwOnError() : { data: {
        levels: data.levels, user_settings: [{ distance_mode: data.distanceMode, approach_pct: data.approachPct,
          stale_review_days: data.staleReviewDays ?? 14, cooldown_min: data.cooldownMin ?? 30 }],
        boards: JSON.parse(localStorage.getItem('chart-whispers:watch-board:v1:demo') ?? 'null')?.boards ?? boards,
        alert_events: activity?.alerts ?? [], level_outcomes: stats?.samples ?? [],
        journal_entries: data.journal ?? [], level_templates: data.templates,
        backtest_runs: JSON.parse(localStorage.getItem('chart-whispers:demo-backtest-runs') ?? '[]'),
      } }
      if (!record.data) throw new Error()
      const payload = JSON.stringify({ schema: 1, exported_at: new Date().toISOString(), demo: !database, ...record.data }, null, 2)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
      link.download = 'chart-whispers.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
      setMessage('Export ready. Keep this file private.')
    } catch {
      setMessage('Export failed. Check your connection and try again.')
    } finally { setPending(false) }
  }

  async function erase() {
    if (!database || confirmation !== 'DELETE') return
    setPending(true)
    try {
      const auth = await database.auth.getUser()
      if (!userId || auth.data.user?.id !== userId) throw new Error()
      await database.rpc('delete_my_account', { confirmation, expected_user: userId }).throwOnError()
    } catch {
      setMessage('Could not confirm account deletion. Check your account before trying again.')
      setPending(false)
      return
    }
    try {
      try {
        localStorage.removeItem(offlineKey(userId))
        localStorage.removeItem('chart-whispers:watch-board:v1:' + userId)
      } catch { /* Continue signing out even if browser storage is disabled. */ }
      await database.auth.signOut({ scope: 'local' })
    } finally { window.location.replace('/') }
  }

  return <div className="stats-page settings-page">
    <h1>Settings</h1>
    <form className="summary-card" onSubmit={event => { event.preventDefault(); void run(save) }}>
      <h2>Level review</h2>
      <label>Review interval in days
        <input type="number" min="1" step="1" max="2147483647" required value={days} onChange={event => setDays(event.target.value)} />
      </label>
      <p className="muted">Stats shows due levels from the next market open if the interval ends outside a trading session.</p>
      <label>Distance unit
        <select value={mode} onChange={event => setMode(event.target.value === 'atr' ? 'atr' : 'percent')}>
          <option value="percent">Percent</option><option value="atr">ATR</option>
        </select>
      </label>
      <button type="submit" className="primary" disabled={disabled}>Save settings</button>
    </form>
    <section className="summary-card">
      <h2>Your data</h2>
      <p className="muted">{database ? 'Download your private workspace' : 'Download the demo data on this device'} as JSON, including notes, boards and backtests.</p>
      <button type="button" disabled={disabled} onClick={download}>Export all data</button>
      {database && <details>
        <summary>Delete account</summary>
        <p>This permanently deletes your account, all saved data and level history on every device. Export your data first if you want a copy.</p>
        <label>Type DELETE to confirm<input autoComplete="off" value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <button type="button" disabled={disabled || confirmation !== 'DELETE'} onClick={erase}>Permanently delete my account</button>
      </details>}
      {message && <p role="status">{message}</p>}
    </section>
  </div>
}
