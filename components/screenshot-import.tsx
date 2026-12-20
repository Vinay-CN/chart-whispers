'use client'

import { useEffect, useRef, useState } from 'react'
import { horizontalRows, pixelPrice } from '../lib/core/screenshot'
import { timeframes, type Instrument, type SavedLevel } from '../lib/workspace/model'
import { SymbolPicker } from './symbol-picker'
import './screenshot-import.css'

type Candidate = { y: number; label: string; checked: boolean }

export function ScreenshotImport({ catalog, busy, save, close }: {
  catalog: Instrument[]; busy: boolean; save: (levels: SavedLevel[]) => Promise<boolean>; close: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const worker = useRef<Worker | null>(null)
  const [height, setHeight] = useState(0)
  const [points, setPoints] = useState<number[]>([])
  const [prices, setPrices] = useState(['', ''])
  const [rows, setRows] = useState<Candidate[]>([])
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const priceAt = (y: number) => pixelPrice({ y: points[0], price: Number(prices[0]) }, { y: points[1], price: Number(prices[1]) }, y)
  const calibrated = points.length === 2 && priceAt(points[0]) !== null
  useEffect(() => () => worker.current?.terminate(), [])

  function reset() {
    setPoints([])
    setPrices(['', ''])
    setStatus('')
    setRows([])
  }

  async function load(file: File) {
    reset()
    setHeight(0)
    setLoading(true)
    try {
      if (file.size > 20_000_000 || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error()
      const bitmap = await createImageBitmap(file)
      try {
        const target = canvas.current
        if (!target) return
        const ratio = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
        target.width = Math.max(1, Math.round(bitmap.width * ratio))
        target.height = Math.max(1, Math.round(bitmap.height * ratio))
        target.getContext('2d')!.drawImage(bitmap, 0, 0, target.width, target.height)
        setHeight(target.height)
      } finally { bitmap.close() }
    } catch { setStatus('Choose a PNG, JPEG or WebP file up to 20 MB.') }
    finally { setLoading(false) }
  }

  function add(candidates: number[]) {
    const next = [...rows]
    for (const y of candidates) {
      if (priceAt(y) && !next.some(row => Math.abs(row.y - y) < 2)) next.push({ y, label: 'S1', checked: false })
    }
    setRows(next)
    setStatus(next.length === rows.length ? 'No new lines at valid prices. Click a line to add it manually.' : '')
  }

  function detect() {
    const target = canvas.current!
    const job = new Worker('/line-worker.js')
    worker.current = job
    setDetecting(true)
    function finish(segments: Int32Array | null) {
      job.terminate()
      clearTimeout(timeout)
      setDetecting(false)
      if (segments) add(horizontalRows(segments, target.width))
      else setStatus('Detection unavailable. Click lines to add them manually.')
    }
    const timeout = setTimeout(() => finish(null), 30000)
    job.onerror = () => finish(null)
    job.onmessage = event => finish(event.data)
    job.postMessage(target.getContext('2d')!.getImageData(0, 0, target.width, target.height))
  }

  function change(index: number, patch: Partial<Candidate>) {
    setRows(rows.map((row, i) => i === index ? { ...row, ...patch } : row))
  }

  return <form className="panel stack shot-import" onSubmit={async event => {
    event.preventDefault()
    if (!calibrated || detecting || busy) return
    const fields = new FormData(event.currentTarget)
    const selected = rows.filter(row => row.checked)
    if (!selected.length) return
    const levels = selected.map(({ y, label }): SavedLevel => {
      const price = Number(priceAt(y)!.toFixed(2))
      return { id: crypto.randomUUID(), symbol: String(fields.get('symbol')).trim().toUpperCase(), active: true,
        label, kind: label.startsWith('S') ? 'support' : 'resistance', low: price, high: price,
        timeframe: fields.get('frame') as SavedLevel['timeframe'], revision: 1, notes: '', tags: ['Screenshot'] }
    })
    if (await save(levels)) close()
  }}>
    <div className="page-head"><h2>Import from screenshot</h2><button type="button" onClick={close}>Cancel</button></div>
    <p>Use a linear price axis. The image stays on this device.</p>
    <div className="actions">
      <SymbolPicker catalog={catalog} />
      <label>Timeframe<select name="frame">{timeframes.map(frame => <option key={frame}>{frame}</option>)}</select></label>
      <label>Chart image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={loading || detecting}
        onChange={event => { const file = event.target.files?.[0]; if (file) void load(file) }} /></label>
    </div>
    {!!height && <p>{points.length < 2 ? 'Click price-axis point ' + (points.length + 1) + ' of 2.' :
      calibrated ? 'Click a line or detect horizontal lines. Check each price to save it.' : 'Enter two distinct positive prices for the marked rows.'}</p>}
    <div className="shot-image" hidden={!height}>
      <canvas ref={canvas} aria-label="Calibrate price axis or select lines" onClick={event => {
        if (detecting) return
        const rect = event.currentTarget.getBoundingClientRect()
        const y = (event.clientY - rect.top) / rect.height * height
        if (points.length < 2) {
          if (Math.abs(y - points[0]) < 1) return setStatus('Choose a different height for point 2.')
          setStatus('')
          setPoints([...points, y])
        } else if (calibrated) add([y])
      }} />
      {points.map((y, i) => <span key={i} style={{ top: y / height * 100 + '%' }}>{i + 1}</span>)}
      {rows.map(row => <i key={row.y} style={{ top: row.y / height * 100 + '%' }} />)}
    </div>
    <div className="actions">
      {points.map((y, i) => <label key={y}>Price at point {i + 1}
        <input type="number" required step="any" min="0.01" disabled={detecting} value={prices[i]} onChange={event => {
          setRows([])
          setPrices(prices.map((value, j) => i === j ? event.target.value : value))
        }} /></label>)}
      {!!points.length && <button type="button" disabled={detecting} onClick={reset}>Recalibrate</button>}
      {calibrated && <button type="button" disabled={detecting} onClick={detect}>{detecting ? 'Detecting…' : 'Detect lines'}</button>}
    </div>
    {status && <p role="status">{status}</p>}
    {rows.map((row, i) => <div className="actions" key={row.y}>
      <label><input type="checkbox" checked={row.checked} onChange={event => change(i, { checked: event.target.checked })} />
        Confirm ₹{priceAt(row.y)?.toFixed(2)}</label>
      <select aria-label={'Label for line ' + (i + 1)} value={row.label} onChange={event => change(i, { label: event.target.value })}>
        {['S1','S2','R1','R2'].map(label => <option key={label}>{label}</option>)}
      </select>
    </div>)}
    <button className="primary" disabled={busy || detecting || !rows.some(row => row.checked)}>Save confirmed levels</button>
  </form>
}
