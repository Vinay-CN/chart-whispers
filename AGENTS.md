# AGENTS.md — Chart Whispers

Read this file fully before doing any work in this repo. It is the source of truth for scope, stack, rules and definitions. If a request conflicts with this file, ask before deviating.

## 1. What we are building

**Chart Whispers** — a free, cross-device app for my manual NSE F&O analysis. It stores my levels, scans all 230 tracked stocks, shows charts and reference levels, and helps me review my levels over time.

### The problem (owner's pain points)
1. Lines I draw on charts every day disappear.
2. Nothing syncs between my laptop and my phone.
3. I can't scan "which stocks are near my levels right now?" without opening every chart.
4. I need a quick way to see which stocks are near my levels without opening charts one by one.

### The core idea
Levels live in **my own cloud database**, not inside a charting app. The dashboard, watch board and status history all read from that one source of truth.

### Non-goals (do NOT build)
- No order placement or trading of any kind.
- No buy/sell recommendations or signals presented as advice.
- No paid services. Everything must run at ₹0.

## 2. Stack (all free)

| Concern | Choice |
|---|---|
| App | Next.js (App Router) + TypeScript (strict) + Tailwind |
| Auth + DB + sync | Supabase (Postgres, Auth, Row Level Security) — free tier |
| Charts | TradingView `lightweight-charts` (open source) |
| Grid | `react-grid-layout` (drag, resize, rearrange) |
| Alert status and outcomes | Core state machine and event history; external delivery is post-v1 |
| Live prices | Angel One SmartAPI (free) behind a `PriceProvider` interface |
| Worker | Node + TypeScript process (`/worker`), runs locally or on a free host |
| Tests | Vitest (unit), Playwright (e2e + screenshots) |
| Hosting | Vercel free tier (app) |
| PWA | Installable, offline-capable on phone (manifest + service worker) |
| Screenshot import | Browser-side OpenCV.js line detection or manual clicks after two-point price-axis calibration |

## 3. Repo layout

```
/app                 Next.js routes (dashboard, levels, board, chart/[symbol], stats, settings)
/components          UI components
/lib/core            PURE logic — no I/O. distance, zones, filters, alert state machine, market hours
/lib/providers       PriceProvider interface + MockProvider + AngelOneProvider
/lib/db              Supabase client + typed queries
/worker              Worker processes for market data and background tasks
/supabase/migrations SQL migrations
/data/raw/niftyFnO.csv, data/raw/ind_nifty500list.csv local source files (gitignored)
/data/fno_stocks.csv symbol, name, instrument_type, sector, lot_size, lot_size_next, angel_token
/data/sector_overrides.csv symbol, sector, source (codex-assigned for assigned rows)
/docs                ARCHITECTURE.md, diagrams (Mermaid), CHECKPOINTS.md, screenshots/
/tests               unit + e2e
```

Rule: anything in `/lib/core` must be pure functions with unit tests. All business rules live there, never inside React components or the worker loop.

## 4. Data model (Supabase / Postgres)

The notification-delivery fields in `user_settings`, `level_alert_settings`, `push_subscriptions` and `alert_events.delivery_status` are schema notes reserved for post-v1. They are not v1 delivery requirements. Keep `alert_events`, `level_state` and `level_outcomes` active in v1 for status and hit-rate logic.

```sql
levels(
  id uuid pk, user_id uuid fk auth.users,
  symbol text not null,
  kind text check (kind in ('support','resistance','trendline')),
  trend_role text,            -- support or resistance for trendlines, otherwise null
  revision int not null default 1,
  label text,                 -- S1, S2, R1, R2, custom
  price_low numeric not null, -- single price: low = high
  price_high numeric not null,
  -- trendline only: two anchor points
  t1 timestamptz, p1 numeric, t2 timestamptz, p2 numeric,
  timeframe text default '1d',
  notes text, tags text[],
  source_timeframe text,      -- optional provenance when copied from another timeframe
  active boolean default true,
  created_at timestamptz default now(),
  last_reviewed_at timestamptz
)

alert_events(
  id uuid pk, level_id uuid fk, user_id uuid,
  kind text check (kind in ('approaching','touched','broken')),
  delivery_status text not null default 'unknown' check (delivery_status in ('sent','failed','unknown')),
  price numeric, fired_at timestamptz default now()
)

level_outcomes(
  id uuid pk, level_id uuid fk, user_id uuid,
  result text check (result in ('respected','broken')),
  recorded_at timestamptz default now()
)

level_state(
  level_id uuid pk fk levels, revision int not null,
  state text default 'idle',    -- idle, approaching, touched, broken
  last_price numeric, last_price_at timestamptz,
  quote_time_source text,       -- exchange or fetch, null until a quote is accepted
  last_candle_close_at timestamptz, open_touch_at timestamptz,
  last_sent jsonb default '{}'  -- event kind to most recent send/reservation timestamp
)

boards(
  id uuid pk, user_id uuid,
  name text, filters jsonb, layout jsonb,
  updated_at timestamptz default now()
)

user_settings(
  user_id uuid pk,
  approach_pct numeric default 0.5,
  cooldown_min int default 30,
  telegram_chat_id text,
  alerts_enabled boolean default true,
  distance_mode text default 'percent', -- percent or ATR
  quiet_start time, quiet_end time,
  premarket_digest boolean default false,
  postmarket_summary boolean default false,
  stale_review_days int,
  push_enabled boolean default false
)

level_alert_settings(
  level_id uuid pk fk levels, user_id uuid,
  approach_pct numeric, cooldown_min int,
  approaching_enabled boolean default true,
  touched_enabled boolean default true,
  broken_enabled boolean default true,
  telegram_enabled boolean default true,
  push_enabled boolean default true
)

level_templates(
  id uuid pk, user_id uuid, name text,
  levels jsonb, created_at timestamptz default now()
)

push_subscriptions(
  id uuid pk, user_id uuid,
  endpoint text, p256dh text, auth_secret text,
  created_at timestamptz default now()
)

reference_levels(
  id uuid pk, user_id uuid, symbol text,
  kind text, timeframe text, price_low numeric, price_high numeric,
  expiry date, as_of timestamptz, computed_at timestamptz default now()
)

oi_snapshots(
  id uuid pk, user_id uuid, symbol text, expiry date, strike numeric,
  option_type text, open_interest numeric, oi_change numeric,
  captured_at timestamptz default now()
)

journal_entries(
  id uuid pk, level_id uuid fk levels, user_id uuid,
  note text, created_at timestamptz default now()
)

backtest_runs(
  id uuid pk, user_id uuid, level_id uuid fk levels,
  timeframe text, from_at timestamptz, to_at timestamptz,
  result jsonb, created_at timestamptz default now()
)

```

Enable RLS on every table. On user-owned tables, including the added tables, restrict reads and writes to `user_id = auth.uid()`. Enforce matching parent ownership on level-linked rows. Event and outcome ownership must match the parent level. On `level_state`, deny browser roles all access. The service-role worker maintains the checkpoint, and a database trigger initializes or resets it after level edits.

The committed `data/fno_stocks.csv` symbol catalog has the columns `symbol`, `name`, `instrument_type` (`index` or `stock`), `sector`, `lot_size` (as of the source month), `lot_size_next` (following month), and `angel_token` (blank because Angel One resolves instruments at startup). A source `-` for the next-month lot is stored as blank; current-month lots must be positive integers, and populated next-month lots must also be positive integers. This static catalog is not a user-owned Supabase table. Indices use sector `Index`; stock sectors come from the Nifty 500 Industry field or a traceable `codex-assigned` row in `data/sector_overrides.csv`.

Keep one checkpoint per level. Initialize its candle watermark to the revision start (or reactivation time), then advance it to each consumed candle close. Preserve `last_sent` on reset. For each worker decision, lock the level then its checkpoint, verify the revision and active flag, and commit state, outcome and any alert event together. These event and outcome records support v1 status and stats. External dispatch is post-v1; retain the delivery fields and reservation rules for that future integration. Store confirmed Telegram acceptance as `sent`, a definite rejection as `failed`, and an ambiguous or interrupted attempt as `unknown`. Never resend an unknown attempt. Track delivery on `alert_events` itself.

## 5. Definitions (implement exactly; unit-test every one)

Let `p` = last traded price. A level has `low` and `high` (equal for a single price; trendline value computed at time t by linear interpolation/extrapolation of (t1,p1)-(t2,p2)).

- **Distance %** to a level: if `low <= p <= high` → `0` (inside zone). Else distance to the **nearest edge**: `abs(p - edge) / p * 100`.
- **Near resistance**: `p < low` of a resistance AND distance ≤ threshold.
- **Near support**: `p > high` of a support AND distance ≤ threshold.
- **In zone**: `low <= p <= high`.
- **Broke out (today)**: last **completed** candle (level's timeframe) closed above a resistance `high`.
- **Broke down (today)**: last completed candle closed below a support `low`.
- **Nearest level** for a stock: active level with the smallest distance %.

### Alert state machine (per level)
`idle → approaching → touched → broken`
- `approaching`: distance ≤ `approach_pct`.
- `touched`: price enters the zone (or crosses a single-price level).
- `broken`: completed candle closes beyond the level (see above).
- **Cooldown**: never send the same `kind` for the same level twice within `cooldown_min`.
- **Hysteresis/reset**: return to `idle` only after distance > `2 × approach_pct`. This prevents spam when price oscillates around a level.

### Level outcomes (accuracy stats)
- `respected`: after `touched`, price moves away from the level by ≥ `2 × approach_pct` in the expected direction (up from support, down from resistance) without a `broken` event.
- `broken`: a `broken` event fires.
- Hit rate = respected / (respected + broken), per symbol and overall.

### Market hours
- Default session: Mon–Fri, 09:15–15:30 Asia/Kolkata. **Make open/close configurable** (NSE has changed F&O timings — verify current timing on NSE before demo).
- Holidays: read from `/data/nse_holidays.json` (manually maintained).
- The worker does nothing outside market hours.

### Boundary cases and precedence

| ID | Case | Rule |
|---|---|---|
| G1 | Zero or invalid prices, inverted zones and degenerate trendlines | Accept only finite positive price inputs and low ≤ high. Require two distinct anchor times and order the time/price pairs together. Skip samples with invalid LTP or nonpositive projected line values, preserving prior state. Compute with full precision and round only for display. |
| G2 | A trendline has no support/resistance direction | A trendline must have trend_role support or resistance. Other level kinds leave it null. Use the role for directional filters, breaks and outcomes. Evaluate the line at quote time for distance and at candle close time for breaks. |
| G3 | Equidistant levels and mixed statuses on one stock | Rank active levels by raw distance then ascending level UUID. Rank tied stocks by symbol. A stock passes a status filter when any active level matches. The nearest-level column always reports the overall nearest active level. |
| A1 | A poll skips the approach band or satisfies several events | Choose one advance per observation in priority order broken, touched, approaching. Allow direct jumps from idle. On the first sample, zone membership can establish a touch. Later, detect a single-price crossing when the signed offset changes sign or reaches zero. For moving lines compare each price with its contemporaneous line. Treat a jump across an entire multi-price zone with neither sample inside as unobserved contact. |
| A2 | Approaching from the far side of a level | Keep the §5 alert test direction-independent. Emit approaching only on entry into that state. Dashboard near-support and near-resistance filters retain their directional tests. |
| A3 | Repeated bars, oscillation, and cooldown expiry | Consume each completed candle once per level revision. After a break, re-arm break notifications only after a completed close returns to or inside the unbroken side of the edge. Consecutive closes beyond it may still match the dashboard filter. On later observations with no higher-priority advance, reset to idle only when distance is strictly greater than twice the approach percent. Otherwise retain state. Suppress the same kind while elapsed time is strictly less than cooldown. Equality permits a new transition to notify. Suppression still advances state. |
| A4 | Multiple outcomes for a touch, equality at reset, and zero history | Open one outcome episode on touch. Resolve once, first checking a fresh qualifying break, then checking expected-direction retreat at distance ≥ twice the threshold. Equality resolves a respected outcome even though reset needs strict excess. A direct break records one broken outcome. An unresolved touch contributes nothing to hit rate. Display an empty state when the denominator is zero. |
| C1 | “Today,” yesterday’s daily bar and unfinished candles | Use the Asia/Kolkata session date of candle close. For the today filters require the most recent completed candle to close in today’s session. Compare strictly beyond the edge. Equality is in-zone. A daily close can therefore first qualify at session close. Process only candle closes newer than the level revision, and process the latest available close once when polling resumes. Label the event with the candle’s session date. |
| C2 | Final close, off-hours gaps and holiday boundaries | Use inclusive configured open and close, exclude weekends and listed holidays, and schedule a final in-session poll at close. If a candle finalizes later, evaluate it on the next eligible tick. Do not infer intraday contact across a session gap. Reset previous-price crossing history on session change and retain cooldown history. |
| D1 | Missing quotes, stale data and partial broker failures | Prefer the provider’s source timestamp (quote_time_source = exchange). When absent, use worker fetch time (fetch). Store the chosen timestamp and source together in level_state. A supplied stale timestamp cannot fall back to fetch time. Accept only a current-session LTP with age between 0 and 60 seconds inclusive and a timestamp newer than the previous accepted quote. Skip only the affected quote evaluation. Evaluate a valid new completed candle independently. Display unavailable quotes as unavailable. |
| D2 | Editing or disabling a level during an episode | Start levels.revision at 1. Increment it once per edit that changes bounds, anchors, kind, timeframe or trend_role, and only on those changes. On revision change or reactivation, start in idle with fresh observation history and abandon an unresolved touch. Preserve historical outcomes and per-kind cooldown across revisions and reactivation. Cosmetic edits retain state. |
| D3 | Configuration edge values | Require a finite approach percent greater than zero and a nonnegative integer cooldown in minutes. Zero cooldown removes time suppression while transition and hysteresis rules still apply. |

## 6. Price data

```ts
interface PriceProvider {
  getLtp(symbols: readonly string[]): Promise<Partial<Record<string, PriceQuote>>>;
  getCandles(symbol: string, timeframe: Timeframe, from: Date, to: Date): Promise<Candle[]>;
  getOptionChain(symbol: string, expiry: string): Promise<OptionChain>;
}
```

- `MockProvider` — deterministic random walk around seed prices (seeded RNG so tests are repeatable). Default in dev and tests.
- `AngelOneProvider` — Angel One SmartAPI. Log in with client code + PIN + TOTP from env. Map symbols → tokens via the scrip master. Batch LTP requests in chunks (check SmartAPI docs for the per-request limit and rate limits; respect them). Re-login daily when the session expires.
- Select with env `PRICE_PROVIDER=mock|angel`.
- Each quote contains price, an epoch-millisecond timestamp, and `quote_time_source` (`exchange` or `fetch`). Missing quotes are omitted. The core validates freshness.
- Authenticated scans use a server quote cache with a 5 s refresh target. A full chart uses the server chart stream with a 2 s polling fallback. The worker, when configured separately, polls every 60 s.
- Support 5m, 15m, 1h, 1D and 1W candles. Fetch option-chain OI for the current expiry when the provider supports it. Show data freshness and unavailable values explicitly.

## 7. Full product screens and workflows

1. **Levels** — pick a symbol (search the F&O list), add S1/S2/R1/R2 or custom; single price or zone; notes, tags, active toggle, "mark reviewed". CSV import/export, full data export, copy levels across timeframes, reusable templates and per-level journal. Import from a screenshot by calibrating two price-axis points, then detecting horizontal lines in-browser with OpenCV.js or clicking lines manually. Show every candidate for confirmation before saving.
2. **Dashboard** — table of all symbols with levels: price, nearest level (label + kind), distance in % or ATR units, status chip, expiry badge, lot size and OI change. Sort by distance. Filters (below) and a sector proximity heatmap.
3. **Watch Board** — the headline feature:
   - Filters: near_resistance, near_support, broke_out_today, broke_down_today, in_zone; sector multi-select; max distance in % or ATR units.
   - Matching stocks render as a grid of mini `lightweight-charts` with saved levels drawn (support green, resistance orange, zones as bands).
   - `react-grid-layout`: draggable, resizable; presets 2×2 / 3×3 / 4×4; optional **group by sector** (collapsible sections).
   - Chart header: symbol, LTP, nearest level, distance % (colour-coded). Click → full chart.
   - Save named boards (filters + layout) to Supabase so they sync across devices.
   - Performance: max 16 charts per page, lazy-mount on scroll into view, throttled updates.
   - Mobile (< 768 px): single-column swipe list, no drag/resize.
4. **Chart / [symbol]** — full candle chart for 5m/15m/1h/1D/1W; click to add a horizontal level; drag a level to edit; levels saved instantly. Show PDH/PDL, weekly and monthly highs/lows, classic pivots, CPR and current-expiry maximum call/put OI strikes separately from my levels. A reference level can be adopted as my level.
5. **Stats and learning** — level hit rate overall, per symbol, timeframe and sector; recent alert history, journal entries and a historical candle backtest of my levels.
6. **Settings** — stale-level review interval, distance mode, full data export and account deletion.

Across screens, provide an offline-capable PWA, dark mode and keyboard shortcuts. Offline edits queue safely and reconcile when connectivity returns.

## 8. Future (post-v1)

The owner decided after using the app that Dashboard and Watch Board filters plus status chips cover the daily need to identify stocks near levels. External notifications and market summaries are out of scope for v1. Keep the core alert state machine, `alert_events` and `level_outcomes` for status chips, alert history and hit-rate statistics.

Post-v1 features: Telegram and Web Push delivery, per-level and global notification settings, quiet hours, pre-market digests and post-market summaries. Stale-level review reminders remain a v1 feature and are independent of notification delivery.

## 9. Security rules (non-negotiable)

- Secrets only in `.env.local` / host env vars. Commit `.env.example` with empty placeholders.
- Never log, print, or commit broker credentials or future notification-channel secrets.
- Broker credentials are used **only** in `/worker` and server-side code, never shipped to the browser.
- Use the Supabase publishable key with RLS for live v1. Live v1 does not require a Supabase secret or service role key.

## 10. Working rules for the agent

- Work in small steps. Each step: plan → implement → run `npm test` → summarise what changed.
- Write/extend unit tests in `/tests` **before** changing anything in `/lib/core`.
- Do not add a dependency without stating why; prefer the stack above.
- Keep `docs/ARCHITECTURE.md` and the diagrams in sync with the code.
- Use conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- One branch + one PR per checkpoint task. PR description must include: problem, change, how tested, screenshots.
- If something in this file is ambiguous, ask instead of guessing.

## 11. Contest lifecycle and evidence (GeeksforGeeks 1-Month Build Challenge)

This is a solo project built across eight lifecycle stages. Every stage must leave evidence in the repo.

| # | Stage | Main output in repo |
|---|---|---|
| 1 | Understand | `docs/01-understand.md` — problem, users, pain points, success metrics, non-goals |
| 2 | Plan | `docs/02-plan.md` — milestones, GitHub issues, risks |
| 3 | Design | `docs/ARCHITECTURE.md`, `docs/diagrams.md` (Mermaid), DB migrations |
| 4 | Build | Feature PRs, one per issue |
| 5 | Test | Unit, characterization and e2e tests; coverage report |
| 6 | Debug / Fix | Real bug issue → failing test → fix PR |
| 7 | Review & Ship | Codex code review on PRs; deploy to Vercel; tagged GitHub release |
| 8 | Automate | GitHub Actions: CI on every PR, scheduled jobs, Codex in CI |

(If the official stage names differ, rename the stages here and in `docs/evidence/`. Keep the structure.)

### Evidence Pack (required for submission)
- One file per stage: `docs/evidence/0N-<stage>.md`.
- Every Codex session gets one row in that file:

| Date | Surface (CLI / IDE / Cloud / GitHub review / exec in CI) | Model | Reasoning effort | Why this model + effort | Task / prompt (short) | Result | Commit / PR / issue link |
|---|---|---|---|---|---|---|---|

- Add a screenshot per stage in `docs/evidence/screenshots/`.
- `docs/evidence/README.md` summarises: stages covered, Codex features used, model/effort choices, and what you'd do differently.
- When you (Codex) finish a task, **append the row for that session** to the right evidence file. Leave Model and Effort for the human to confirm if you don't know them.

### Model and reasoning-effort policy
Match cost to difficulty, and write down why each time:
- **Low effort / fastest model:** boilerplate, renames, formatting, docs edits, CSV data, simple UI tweaks.
- **Medium effort:** normal feature work with clear specs (screens, CRUD, wiring providers).
- **High effort / strongest model:** designing the alert state machine and the definitions in section 5, debugging real bugs, security review, code review of core logic, architecture changes.
- Don't use high effort for trivial tasks, and don't use low effort for core logic or debugging.

### Commit history
- Commit small and often with conventional commits. Never squash the whole project into one commit; the commit history is judged.
- Link commits and PRs to issues (`fixes #12`).

## 12. Definition of done (full product)

- [ ] Levels add/edit/delete, review, journal, CSV import/export and full data export sync across laptop and phone.
- [ ] Screenshot import calibrates two price-axis points, detects horizontal candidates in-browser or accepts manual clicks, and saves only owner-confirmed levels.
- [ ] Copy levels across timeframes and apply saved level templates.
- [ ] Dashboard ranks all 230 tracked stocks with working filters, %/ATR distance, expiry badges, lot size and OI change.
- [ ] Watch Board filters, sector grouping, drag/resize, saved boards, mobile layout and up to 16 responsive charts.
- [ ] Full charts support 5m, 15m, 1h, 1D and 1W and direct level editing.
- [ ] PDH/PDL, weekly/monthly H/L, classic pivots, CPR and current-expiry max call/put OI reference levels display separately and can be adopted.
- [ ] Sector proximity heatmap shows the tracked universe and links to matching stocks.
- [ ] Stale-level review reminders work with the market calendar.
- [ ] Stats show hit rates overall and by symbol, timeframe and sector, with recent alerts and journal context.
- [ ] Historical candle backtests of my levels show the period, timeframe, assumptions and outcomes.
- [ ] Mock and Angel One providers are switchable by env; live OI and expiry data show freshness.
- [ ] All `/lib/core` logic is unit-tested and `npm test` is green.
- [ ] Installable offline PWA, dark mode and keyboard shortcuts work on supported devices.
- [ ] Full data export includes levels, settings, boards, alert events, outcomes, journal, templates and backtest results. Account deletion removes all user data and associated worker state.
- [ ] README, ARCHITECTURE.md, Mermaid diagrams and screenshots are current.
- [ ] Vercel demo works with MockProvider and no broker secrets; all recurring services cost ₹0.
- [ ] GitHub Actions PR CI and a scheduled workflow are green.
- [ ] Evidence Pack covers all eight stages, and the tagged `v1.0.0` release includes run instructions.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
