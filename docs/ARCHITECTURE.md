# Chart Whispers architecture

Chart Whispers stores a trader’s levels in Supabase. The same account can edit a level on a laptop, see it on a phone and receive a Telegram alert while both devices are closed. This is the full-product design. [System, tick, state and data diagrams](diagrams.md) accompany the [phased plan](02-plan.md).

## Runtime boundaries

| Component | Responsibility |
|---|---|
| Next.js App Router on Vercel | The PWA serves Levels, Dashboard, Watch Board, full chart, Stats and Settings. Signed-in clients query through the anon key and user JWT. Server routes supply quotes and candles through the provider interface. Only server code can access broker credentials. |
| Supabase Auth and Postgres | Auth supplies the user identity. Levels, named boards, settings, alert history and outcomes persist across devices. Enable row-level security on every application table and check ownership on reads and writes. Validate that child events and outcomes belong to the same user as their parent level. |
| PriceProvider | Both server and worker call getLtp for a list and getCandles for one symbol, timeframe and interval. PRICE_PROVIDER selects seeded mock data or Angel One SmartAPI. The Angel adapter resolves tokens from the scrip master, batches within documented limits and renews expired sessions. The mock provider supplies repeatable data for development, CI and the public demo. |
| lib/core | Pure functions evaluate geometry, filters, session membership, state transitions and outcomes from explicit prices, timestamps, settings and prior state. Callers supply time and holiday data. Tests precede changes to these functions. |
| Node worker | Runs locally or on a free host independently of Vercel and open browser tabs. It owns the Supabase service-role key and Telegram bot token. Every 60 seconds it checks the configurable Kolkata session and holiday calendar before doing I/O for the tick. |
| Telegram | The worker addresses the user’s configured chat. Messages identify symbol, event, level, price and distance and include a chart link. Broker login, Telegram tokens and chat credentials stay out of browser bundles and logs. |

## Reads, writes and timing

Saving a level writes its price bounds, kind, timeframe, notes and optional trendline anchors under the signed-in user. The dashboard joins active levels with quotes, computes distance to the nearest edge and ranks the 230-symbol fixture. The board uses the same filters, lazily mounts up to 16 chart tiles and updates prices every three seconds. Filters and layout travel together in a named board. The full chart saves edits immediately. Stats reads persisted outcomes and events so a page reload preserves history.

On an eligible tick, load enabled users’ active levels, settings and prior state. Deduplicate LTP requests by symbol and candle requests by symbol and timeframe. Evaluate each user's levels separately. A completed candle determines a break. A sampled price determines approach and touch. Store outcome and event decisions under their owning user. Send eligible messages to connected chats. Measure alert latency from the first qualifying poll through receipt in the chat, recording feed-to-poll delay separately. The Telegram API acknowledgement is a separate timestamp from observed receipt.

## Decisions

On 2026-12-13 the owner approved G1–G3, A1–A4, C1–C2 and D1–D3. The worker stores one checkpoint per level and records Telegram delivery status on the alert event. An ambiguous send stays unknown and is never resent. The schema and evaluation rules are maintained in [AGENTS.md sections 4 and 5](../AGENTS.md#4-data-model-supabase--postgres). See the [initial migration](../supabase/migrations/20261213000100_initial_schema.sql) for database enforcement.

## Expanded workflows

The browser calibrates two price-axis points for screenshot import, detects horizontal candidates locally, and saves only confirmed levels. Saved templates and timeframe copies retain their source. Server-side calculations cache completed-candle reference levels and current-expiry OI snapshots with freshness timestamps. Reference levels appear separately until adopted.

The worker delivers Telegram and VAPID Web Push alerts according to global and per-level preferences, quiet hours, and the market calendar. It also schedules digests, summaries and stale-level reminders. Journal entries and backtest runs belong to the level owner. Offline PWA edits queue locally and reconcile on reconnect. Full export and account deletion cover every user-owned table and push subscription.
