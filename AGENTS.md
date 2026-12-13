# AGENTS.md — Chart Whispers

Read this file fully before doing any work in this repo. It is the source of truth for scope, stack, rules and definitions. If a request conflicts with this file, ask before deviating.

## 1. What we are building

**Chart Whispers** — a free, cross-device app that stores my support/resistance levels for Indian NSE F&O stocks, shows which stocks are near those levels, displays them in a multi-chart watch board, and sends me Telegram alerts.

### The problem (owner's pain points)
1. Lines I draw on charts every day disappear.
2. Nothing syncs between my laptop and my phone.
3. I can't scan "which stocks are near my levels right now?" without opening every chart.
4. I have to keep watching the screen — I want a notification instead.

### The core idea
Levels live in **my own cloud database**, not inside a charting app. The dashboard, watch board and alerts all read from that one source of truth.

### Non-goals (do NOT build)
- No order placement or trading of any kind.
- No buy/sell recommendations or signals presented as advice.
- No paid services. Everything must run at ₹0.
- No screenshot-to-levels AI import in v1 (post-contest idea).

## 2. Stack (all free)

| Concern | Choice |
|---|---|
| App | Next.js (App Router) + TypeScript (strict) + Tailwind |
| Auth + DB + sync | Supabase (Postgres, Auth, Row Level Security) — free tier |
| Charts | TradingView `lightweight-charts` (open source) |
| Grid | `react-grid-layout` (drag, resize, rearrange) |
| Alerts | Telegram Bot API |
| Live prices | Angel One SmartAPI (free) behind a `PriceProvider` interface |
| Worker | Node + TypeScript process (`/worker`), runs locally or on a free host |
| Tests | Vitest (unit), Playwright (e2e + screenshots) |
| Hosting | Vercel free tier (app) |
| PWA | Installable on phone (manifest + service worker) |

## 3. Repo layout

```
/app                 Next.js routes (dashboard, levels, board, chart/[symbol], stats, settings)
/components          UI components
/lib/core            PURE logic — no I/O. distance, zones, filters, alert state machine, market hours
/lib/providers       PriceProvider interface + MockProvider + AngelOneProvider
/lib/db              Supabase client + typed queries
/worker              Alert worker (polls prices, evaluates levels, sends Telegram)
/supabase/migrations SQL migrations
/data/fno_stocks.csv symbol, name, sector, lot_size, angel_token (seed list)
/docs                ARCHITECTURE.md, diagrams (Mermaid), CHECKPOINTS.md, screenshots/
/tests               unit + e2e
```

Rule: anything in `/lib/core` must be pure functions with unit tests. All business rules live there, never inside React components or the worker loop.

## 4. Data model (Supabase / Postgres)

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
  alerts_enabled boolean default true
)
```

Enable RLS on every table. On user-owned tables, restrict reads and writes to `user_id = auth.uid()`. Event and outcome ownership must match the parent level. On `level_state`, deny browser roles all access. The service-role worker maintains the checkpoint, and a database trigger initializes or resets it after level edits.

Keep one checkpoint per level. Initialize its candle watermark to the revision start (or reactivation time), then advance it to each consumed candle close. Preserve `last_sent` on reset. For each worker decision, lock the level then its checkpoint, verify the revision and active flag, and commit state, outcome and any alert event together before dispatch. A send reservation counts toward cooldown while its result is unknown. Store confirmed Telegram acceptance as `sent`, a definite rejection as `failed`, and an ambiguous or interrupted attempt as `unknown`. Never resend an unknown attempt. Track delivery on `alert_events` itself.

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
  getLtp(symbols: string[]): Promise<Record<string, number>>;
  getCandles(symbol: string, timeframe: string, from: Date, to: Date): Promise<Candle[]>;
}
```

- `MockProvider` — deterministic random walk around seed prices (seeded RNG so tests are repeatable). Default in dev and tests.
- `AngelOneProvider` — Angel One SmartAPI. Log in with client code + PIN + TOTP from env. Map symbols → tokens via the scrip master. Batch LTP requests in chunks (check SmartAPI docs for the per-request limit and rate limits; respect them). Re-login daily when the session expires.
- Select with env `PRICE_PROVIDER=mock|angel`.
- UI throttles price updates to every 3 s. Worker polls every 60 s.

## 7. Screens

1. **Levels** — pick a symbol (search the F&O list), add S1/S2/R1/R2 or custom; single price or zone; notes, tags, active toggle, "mark reviewed". CSV import/export.
2. **Dashboard** — table of all symbols with levels: price, nearest level (label + kind), distance %, status chip. Sort by distance. Filters (below).
3. **Watch Board** — the headline feature:
   - Filters: near_resistance, near_support, broke_out_today, broke_down_today, in_zone; sector multi-select; max distance % slider.
   - Matching stocks render as a grid of mini `lightweight-charts` with saved levels drawn (support green, resistance orange, zones as bands).
   - `react-grid-layout`: draggable, resizable; presets 2×2 / 3×3 / 4×4; optional **group by sector** (collapsible sections).
   - Chart header: symbol, LTP, nearest level, distance % (colour-coded). Click → full chart.
   - Save named boards (filters + layout) to Supabase so they sync across devices.
   - Performance: max 16 charts per page, lazy-mount on scroll into view, throttled updates.
   - Mobile (< 768 px): single-column swipe list, no drag/resize.
4. **Chart / [symbol]** — full candle chart; click to add a horizontal level; drag a level to edit; levels saved instantly.
5. **Stats** — level hit rate per symbol and overall; recent alert history.
6. **Settings** — approach %, cooldown, Telegram connect (show bot link + chat-id step), alerts on/off.

## 8. Telegram alerts

- Message format: `🔔 TATASTEEL approaching R1 (₹152.40) — LTP ₹151.95, 0.30% away` / `✅ touched` / `🚀 broke out` / `🔻 broke down`.
- Include a deep link to the chart page.
- Wording is informational only. No "buy"/"sell" language.

## 9. Security rules (non-negotiable)

- Secrets only in `.env.local` / host env vars. Commit `.env.example` with empty placeholders.
- Never log, print, or commit tokens, PINs, TOTP secrets or Telegram bot tokens.
- Broker credentials are used **only** in `/worker` and server-side code, never shipped to the browser.
- Supabase service-role key only in the worker; the browser uses the anon key + RLS.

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

## 12. Definition of done (MVP)

- [ ] Levels add/edit/delete, synced between laptop and phone (same account)
- [ ] Dashboard sorted by distance with working filters
- [ ] Watch Board with filters, sector grouping, drag/resize, saved boards
- [ ] Telegram alerts with cooldown + hysteresis, market hours only
- [ ] Mock provider + Angel One provider, switchable by env
- [ ] All `/lib/core` logic unit-tested; `npm test` green
- [ ] Installable PWA
- [ ] README, ARCHITECTURE.md, Mermaid diagrams, screenshots in `/docs`
- [ ] Live URL on Vercel (works in demo mode with MockProvider, no login secrets needed for judges)
- [ ] GitHub Actions CI green; at least one scheduled workflow
- [ ] Evidence Pack complete for all 8 stages
- [ ] Tagged GitHub release `v1.0.0` with run instructions
