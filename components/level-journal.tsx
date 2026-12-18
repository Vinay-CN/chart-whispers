'use client'

import { useState } from 'react'
import type { JournalEntry } from '../lib/db/levels'

export type LevelJournalData = {
  entries: JournalEntry[]
  saveNote: (entry: JournalEntry, editing: boolean) => Promise<void>
  deleteNote: (id: string) => Promise<void>
  unavailable: boolean
}

const date = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
})

export function LevelJournal({ levelId, journal, busy, run }: {
  levelId: string; journal: LevelJournalData; busy: boolean
  run: (action: () => Promise<void>) => Promise<boolean>
}) {
  const [editing, setEditing] = useState<JournalEntry | null>(null)
  const [note, setNote] = useState('')
  const entries = journal.entries.filter(entry => entry.level_id === levelId)
  return <details className="level-journal">
    <summary>Journal{entries.length > 0 && ' · ' + entries.length}</summary>
    {journal.unavailable ? <p role="status">Could not load journal notes. Reload to retry.</p> : <>
      {entries.length > 0 ? <ul>{entries.map(entry => <li key={entry.id}>
        <time dateTime={entry.created_at}>{date.format(new Date(entry.created_at))} IST</time>
        <p>{entry.note}</p>
        <div className="actions">
          <button type="button" disabled={busy} onClick={() => { setEditing(entry); setNote(entry.note) }}>Edit note</button>
          <button type="button" disabled={busy} onClick={() => {
            if (!window.confirm('Delete this journal note?')) return
            void run(() => journal.deleteNote(entry.id)).then(ok => {
              if (ok && editing?.id === entry.id) { setEditing(null); setNote('') }
            })
          }}>Delete note</button>
        </div>
      </li>)}</ul> : <p className="muted">No notes yet.</p>}
      <form className="stack" onSubmit={event => {
        event.preventDefault()
        const entry = editing ?? { id: crypto.randomUUID(), level_id: levelId, created_at: new Date().toISOString(), note: '' }
        void run(() => journal.saveNote({ ...entry, note }, !!editing)).then(ok => {
          if (ok) { setNote(''); setEditing(null) }
        })
      }}>
        <label>{editing ? 'Edit journal note' : 'Journal note'}
          <textarea required maxLength={2000} rows={2} value={note} onChange={event => setNote(event.target.value)} />
        </label>
        <div className="actions">
          <button type="submit" disabled={busy || !note.trim()}>{editing ? 'Save note' : 'Add note'}</button>
          {editing && <button type="button" onClick={() => { setEditing(null); setNote('') }}>Cancel note edit</button>}
        </div>
      </form>
    </>}
  </details>
}
