import { createClient } from '@supabase/supabase-js'
import { afterEach, expect, it, vi } from 'vitest'
import { recentSessionRange } from '../../lib/core/stats'
import { workspaceLevels } from '../../lib/db/workspace-levels'
import { workspaceActivity } from '../../lib/workspace/activity'

function database(fetch: typeof globalThis.fetch) {
  return createClient('https://example.invalid', 'fixture', {
    auth: { autoRefreshToken: false, persistSession: false }, global: { fetch },
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('reads every level in stable creation order even with a lower server row cap', async () => {
  const offsets: number[] = []
  const rows = Array.from({ length: 1201 }, (_, index) => ({ id: String(index), created_at: '2026-12-17' }))
  const client = database(async input => {
    const url = new URL(String(input))
    const offset = Number(url.searchParams.get('offset'))
    offsets.push(offset)
    expect(url.searchParams.get('order')).toBe('created_at.asc,id.asc')
    const page = rows.slice(offset, offset + Math.min(400, Number(url.searchParams.get('limit'))))
    return Response.json(page, { headers: { 'Content-Range': offset + '-' + (offset + page.length - 1) + '/' + rows.length } })
  })
  expect(await workspaceLevels(client)).toEqual(rows)
  expect(offsets).toEqual([0, 400, 800, 1200])
})

it('discards incomplete results when a later level page fails', async () => {
  const client = database(async input => new URL(String(input)).searchParams.get('offset') === '0'
    ? Response.json([{ id: '1' }], { headers: { 'Content-Range': '0-0/2' } })
    : Response.json({ message: 'Unavailable' }, { status: 403 }))
  expect(await workspaceLevels(client)).toBeNull()
})

it('the Dashboard counts the same last 30 sessions as Stats before the configured open', async () => {
  const now = Date.parse('2026-12-17T09:30:00+05:30')
  vi.spyOn(Date, 'now').mockReturnValue(now)
  vi.stubEnv('MARKET_OPEN', '10:00')
  const ranges: string[][] = []
  const client = database(async input => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/alert_events')) return Response.json([])
    ranges.push(url.searchParams.getAll('recorded_at'))
    const count = url.searchParams.get('result') === 'eq.respected' ? 3 : 1
    return new Response(null, { headers: { 'Content-Range': '*/' + count } })
  })
  const result = await workspaceActivity(client)
  const { from } = recentSessionRange(now, 30, { open: '10:00' })
  const expected = ['gte.' + new Date(from).toISOString(), 'lte.' + new Date(now).toISOString()]
  expect(ranges).toEqual([expected, expected])
  expect(result.outcomes).toEqual({ held: 3, total: 4, rate: .75 })
})
