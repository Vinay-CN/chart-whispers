import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { sessionDate } from '../core'
import type { Runtime } from './smart-api'
import type { Stock } from './catalog'

const url = 'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json'
export type Scrip = { name?: string; symbol?: string; token?: string; exch_seg?: string; instrumenttype?: string; expiry?: string; strike?: string }
type Cache = { date: string; rows: Scrip[] }
export function masterCachePath() {
  return join(process.env.VERCEL ? tmpdir() : join(process.cwd(), '.cache'), 'chart-whispers', 'scrip-master.json')
}
const pending = new Map<string, Promise<Cache>>()

// The broker ships a large JSON array. Decode one object at a time, including
// quotes and escapes split across chunks, and retain only catalog-related rows.
export async function* scripObjects(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let depth = 0, quoted = false, escaped = false
  let state: 'array' | 'first' | 'row' | 'comma' | 'end' = 'array'
  let row = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      for (const char of decoder.decode(value, { stream: true })) {
        if (depth) {
          row += char
          if (row.length > 64_000) throw Error('Oversized instrument')
          if (escaped) escaped = false
          else if (quoted && char === '\\') escaped = true
          else if (char === '"') quoted = !quoted
          else if (!quoted && char === '{') depth++
          else if (!quoted && char === '}' && --depth === 0) {
            yield JSON.parse(row) as Scrip
            row = ''
            state = 'comma'
          }
        } else if (char.trim()) {
          if (state === 'array' && char === '[') state = 'first'
          else if ((state === 'first' || state === 'row') && char === '{') { depth = 1; row = '{' }
          else if ((state === 'first' || state === 'comma') && char === ']') state = 'end'
          else if (state === 'comma' && char === ',') state = 'row'
          else throw Error('Invalid instrument master')
        }
      }
    }
    decoder.decode()
    if (state !== 'end') throw Error('Incomplete instrument master')
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

async function cached(file: string) {
  try {
    const data = JSON.parse(await readFile(file, 'utf8')) as Cache
    if (/^\d{4}-\d{2}-\d{2}$/.test(data.date) && Array.isArray(data.rows) && data.rows.length) return data
  } catch {}
}

async function load(env: Runtime, stocks: readonly Stock[], file?: string): Promise<Cache> {
  const date = sessionDate(env.now())
  const previous = file && await cached(file)
  if (previous && previous.date === date) return previous
  let temp: string | undefined
  try {
    if (file) {
      await mkdir(dirname(file), { recursive: true })
      const marker = file + '.attempt-' + date
      // No duplicate download on restart, even after an upstream failure.
      const attempt = await open(marker, 'wx')
      await attempt.close()
    }
    const res = await env.http(url, { signal: AbortSignal.timeout(150_000), cache: 'no-store' })
    if (!res.ok || !res.body) throw Error('Instrument master unavailable')
    const symbols = new Set(stocks.map(s => s.symbol))
    const rows: Scrip[] = []
    for await (const row of scripObjects(res.body)) {
      if (typeof row.token !== 'string' || !/^\d+$/.test(row.token)) continue
      const exchange = row.exch_seg?.toUpperCase()
      const symbol = row.symbol?.toUpperCase()
      if (((exchange === 'NSE' || exchange === 'NSE_CM') &&
        (row.instrumenttype === 'AMXIDX' || (symbol?.endsWith('-EQ') && symbols.has(symbol.slice(0, -3))))) ||
        (exchange === 'NFO' && row.name && symbols.has(row.name.toUpperCase()))) {
        rows.push({ token: row.token, symbol, name: row.name, exch_seg: exchange,
          instrumenttype: row.instrumenttype, expiry: row.expiry, strike: row.strike })
      }
    }
    if (!rows.some(row => row.exch_seg === 'NSE' || row.exch_seg === 'NSE_CM')) throw Error('No matching NSE instruments')
    const result = { date, rows }
    if (file) {
      temp = file + '.' + randomUUID()
      await writeFile(temp, JSON.stringify(result), { mode: 0o600 })
      await rename(temp, file)
    }
    return result
  } catch {
    if (previous) return previous
    throw Error('Angel One instrument master unavailable and no cached copy')
  } finally {
    if (temp) await rm(temp, { force: true }).catch(() => undefined)
  }
}

export async function loadScripMaster(env: Runtime, stocks: readonly Stock[], file?: string) {
  if (!file) return load(env, stocks)
  let task = pending.get(file)
  if (!task) {
    task = load(env, stocks, file).finally(() => pending.delete(file))
    pending.set(file, task)
  }
  return task
}
