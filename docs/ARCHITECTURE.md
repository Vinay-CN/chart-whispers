# Chart Whispers core

[AGENTS.md §5](../AGENTS.md#5-definitions-implement-exactly-unit-test-every-one) defines the rules. The [core API](../lib/core/index.ts) takes timestamps in epoch milliseconds and prices in the same units throughout. Callers supply the current time, one symbol's data, and any session overrides. The core performs no network, filesystem, database, or notification operations.

## Data flow

- `scan` returns the nearest active level and the union of matching filters for one stock. Pass the selected timeframe's ATR to get ATR units, omit it for percentages, or pass null when ATR is unavailable. Use the raw percent for nearest-level ties. `rankStocks` sorts a copy of the supplied results.
- `initialState` starts a checkpoint at creation time. Apply `revise` at the edit timestamp. On each eligible poll, `evaluate` returns the next state, an optional alert event for status/history, and an optional outcome. Persist the checkpoint and outcome together. External notification delivery is deferred until post-v1.
- Preserve `breakArmed` independently of the visible phase across polls and restarts. Preserve the revision or reactivation start (`since`) separately from the advancing candle watermark. The current SQL checkpoint has no dedicated columns for these two values. Worker integration must restore them before evaluating a resumed tick.
- A candle must carry its actual close instant, timeframe and provider finality flag. Supply one bar per close, including the latest available completed close when resuming. Reference highs and lows use available completed daily bars for the prior trading day, Monday-based week and calendar month. Supply complete period histories to avoid partial ranges.
- The default [holiday list](../data/nse_holidays.json) covers 2026 from NSE F&O circulars [71777](https://nsearchives.nseindia.com/content/circulars/FAOP71777.pdf) and [72262](https://nsearchives.nseindia.com/content/circulars/FAOP72262.pdf). Maintain it annually. An explicit calendar holiday array replaces the default list.

## Calculation conventions

Use [Classic pivot levels](https://www.tradingview.com/support/solutions/43000521824-pivot-points-standard/) through R4/S4 and return the [CPR](https://zerodha.com/varsity/chapter/the-central-pivot-range/) boundaries in price order. [ATR](https://www.tradingview.com/support/solutions/43000501823-average-true-range-atr/) uses a 14-bar Wilder average by default, starting with high minus low when there is no prior close. For one current-expiry chain, equal maximum open interest selects the lower strike on each side. Missing sides and empty hit rates return null.

See the [decision flow](diagrams.md). Run `npm test -- --coverage` for the core report and its 95% thresholds.

## Price providers

`createPriceProvider()` runs on the server or in the worker. Set `PRICE_PROVIDER=mock` for the default demo or `PRICE_PROVIDER=angel` with the four `ANGEL_*` credentials. The worker loads `.env.local` when present. Reuse one instance per client code in a single worker so requests share the session and rate limits.

The mock uses a seeded intraday random walk per symbol and IST session. Quotes and completed candle closes share that series. Weekly candles aggregate completed daily bars. The option chain is synthetic.

The Angel adapter streams the public scrip master on the server and caches the selected instruments on disk. It attempts one download per exchange date and warns when it falls back to the previous file. It matches stocks to NSE cash `-EQ` instruments and indices to NSE index records, then tries exact signed-in NSE search for missing instruments. Unresolved entries and unfetched quotes remain unavailable. It generates a fresh TOTP on the first request, on a new IST date, or after a session error. Each expired read is retried once. Rate limits trigger bounded backoff.

FULL quotes use batches of at most 50 instruments at one request per second. Timestamp precedence is exchange trade time, exchange feed time, then local response time when both exchange fields are absent. `toCoreQuote` preserves provenance for D1. Historical requests use the documented date-window limits and convert broker opening timestamps into session-aware closes. Weekly bars aggregate daily history.

The adapter assembles OI from FULL quotes for listed NFO contracts. If any contract is missing OI, it returns unavailable to avoid ranking an incomplete chain. The nearest listed option expiry can differ from the futures expiry. The chart uses the oldest feed timestamp across batches, bounded by collection start, and omits snapshots aged three minutes or more. If no contracts are listed for the symbol and expiry, it reports `not_supported`.

[SmartAPI market data and historical limits](https://smartapi.angelone.in/docs/MarketData) · [Bulk quote limit](https://smartapi.angelone.in/docs/Instruments) · [Session error codes](https://smartapi.angelone.in/docs/Exceptions)

## Web workspace

- Open `/demo/dashboard` for an anonymous workspace with seeded levels and a fixed MockProvider market snapshot. Demo levels, templates, distance mode and the last demo snapshot stay in the browser.
- Signed-in routes validate the Supabase user on the server. CRUD runs through the browser’s authenticated Supabase client under the existing RLS policies. The database handles signed-in level revisions. Demo revision changes use the same material fields through the core helper. Authenticated market requests fetch from the server provider.
- The dashboard requests symbol/timeframe pairs with active levels. The server refreshes requested quotes in a shared process cache every five seconds and retains candles by symbol/timeframe. The core applies D1 freshness, nearest-level ranking, distance, ATR and filters. Outside the configured NSE session, the server caches completed daily closes separately from live quotes. The expiry badge uses the next listed future when available, while lot sizes come from the dated catalog.
- A full symbol chart subscribes to the authenticated quote stream. The server holds the broker WebSocket and forwards the sanitized quote through server-sent events. The chart polls every two seconds while ticks are unavailable. The signed-in `/status` page reports connection, cache and mapping health.
- The production service worker caches demo navigation, visited public chart documents and app assets. The browser retains up to eight recent demo chart snapshots and the latest demo scan. Private pages, authentication and API responses stay out of the service worker cache.
- Signed-in level edits in an open workspace survive connectivity loss in an owner-specific browser queue. The UI projects changes in order, displays a pending count and retries on reconnect or re-entry. Supabase verifies the original account and compares each full baseline inside a row lock under RLS. A matching result after an interrupted request counts as confirmation. Otherwise a changed baseline pauses replay until the owner picks a version. The SQL function rechecks that choice against the version just displayed.
- Apply the offline level migration before enabling replay. Queue entries include level notes and tags, so use a trusted browser and sync before clearing its storage. Private navigation, atomic batch review, settings, boards, journal and backtest saves require connectivity.

### Daily level review

Open **Levels → Review** or use Cmd/Ctrl+K from a workspace screen. Review carries forward active levels for the selected timeframe. Progress counts symbols with saved active levels. A symbol needs attention until all of those levels have a review timestamp on the current IST date. Demo uses the fixed mock session. Empty rows remain available in All for first entry.

The grid mounts a window of rows and accepts a rectangular spreadsheet paste at the focused cell. The paste box accepts a Symbol column followed by S1, S2, R1 and R2, reordered headers, or labelled text such as `RELIANCE S1: 1,400 R1: 1450–1460`. Blanks preserve saved values. The review CSV carries these four prices or zones for the selected timeframe. Use Saved levels for custom labels, duplicate labels, trendlines, role mismatches and full level CSVs. Review previews the affected rows before a batch save. Mark sector unchanged covers all pending symbols in that sector, including any hidden by search.

Speed mode uses the same market route and chart as a full chart. The numbered keys select S1, S2, R1 and R2 in order. Click a chart price or press A for the selected reference. Suggestions use completed previous-day candles, pivots and CPR, current-expiry OI when available, and recent swings. A swing high must exceed the two completed highs on each side. A swing low must be below the two completed lows on each side. Enter saves the edits and advances, or skips an untouched row. U marks a row unchanged. Escape clears the draft.

Apply [the review migration](../supabase/migrations/20261219000300_level_review.sql) before signed-in use. The authenticated `save_level_review` RPC checks row ownership via RLS, revision and active status in one transaction. A conflict rolls back the full sheet. It changes only prices and timestamps on existing levels, leaving notes, tags and checkpoint resets to the established D2 rules. Demo compares against browser storage immediately before writing the batch.

### Supabase setup

Follow the [Go live setup](../README.md#go-live) to apply migrations and configure email auth with the publishable key. The app validates the user's session and queries under RLS. The default PKCE magic link works in the browser where it was requested. For links opened on a different device, configure the email template to pass `{{ .TokenHash }}` as `token_hash` to the app’s `/auth/callback` route.

The demo works without these environment variables. To test the production PWA locally, run `npm run build` and then `PLAYWRIGHT_PRODUCTION=1 npm run test:e2e`.

## Motion principles

Use Motion for feedback within a screen. Prices update immediately and tint toward green or red for 300 ms. Dashboard rows and shared tab underlines settle in 200 ms. Status chips crossfade in 150 ms and the ladder marker translates across its track with a 220 ms spring without overshoot. Moving the marker leaves the row layout unchanged.

Filter panels and their backdrops use a 220 ms ease-out. The Watch Board fades up to eight cards with 30 ms between starts when filters change. Only the chart drag preview is eased, over 65 ms. The drag gesture still saves the exact pointer price. Edge badges fade in 150 ms. Page navigation stays immediate.

The server render and first hydration pass are static. With `prefers-reduced-motion: reduce`, show final states immediately, including updated text, the ladder marker, sheets, tab underlines and chart geometry. The app uses Motion's lightweight React elements with layout support, the mini DOM animator for price and board fades, and a single shared preference subscription.

## Watch Board

Dashboard and Watch Board share the same scan, filter controls and sector proximity heatmap. The heatmap counts symbols near support, near resistance or in a zone among those matching the current status and distance filters. Selecting a sector narrows the results while leaving other sector counts visible. The scanner receives quotes, the latest completed candle, and ATR per active level timeframe. This avoids downloading full histories for the entire watch list. The chart timeframe controls visible candles. Break filters and ATR continue to use each saved level’s timeframe.

The board paginates before opening any charts. The 2 × 2 and 3 × 3 presets show up to 4 and 9 cards. The 4 × 4 and free layouts show up to 16. Only symbols on the page request chart histories and optional OI. The browser opens each chart canvas on intersection and polls the shared live snapshot every five seconds. On phones the page becomes a vertical swipe list with no drag handles.

Saved boards store filters and chart coordinates in the existing RLS-protected `boards` table. A browser draft retains in-progress rearrangements across reloads. Saving makes a named snapshot available to signed-in devices. Demo named boards and drafts both use local storage. A layout belongs to its preset and visible symbol group, so filtering to a different set does not erase the original arrangement.

The board shares the dark candlestick renderer with the full chart. It shows volume in a separate pane and native price labels on the right scale. The mini chart stays fitted to saved levels and dims the candles and volume. It keeps the right-axis labels and hides the OHLC legend, time axis and left pills. The optional OI channel derives levels from expiry-matched provider snapshots. When the broker cannot supply a chain, the card shows unavailable or unsupported.

The Dashboard, Watch Board and symbol chart display ΔOI for the near-month futures contract. Its tooltip gives the expiry and both observation times in IST. Each open-market scan can request one batch of up to 50 futures through the same paced server provider, at most once a minute per contract. Two observations of the same contract in the same session are needed. The first read shows pending. A stale sample or a gap of three minutes invalidates the comparison. Missing contracts and closed markets show unavailable. The fixed demo clock supplies two deterministic observations.

## Full symbol chart

The full chart combines zoomable candles, a volume pane, and the same level ladder as the Dashboard. It requests one chart timeframe and daily history for reference levels. The daily lookback covers the full previous calendar month. Core functions supply projected trendline values and the previous day, week and month levels, pivots and CPR. Reference values and their source timestamps are cached together per daily history snapshot, session date and calendar. The panel reports the latest completed source candle for each period, including when the prior session is unavailable. Current-expiry OI uses the same snapshot endpoint as the Watch Board.

The shared Lightweight Charts v5 renderer uses a dedicated dark palette, a separate volume pane and native right-axis labels for saved levels and the latest price. The full chart also labels up to six enabled references on its scale. Larger sets remain drawn with their values in the reference panel. Mini charts reserve the scale for saved levels and price. The full chart gives the legend its own row so a wrapped OHLC readout cannot obscure a level pill. Series primitives draw the saved strokes, zone fills, sloped trendlines, left pills, anchors and replay touch markers. The full chart updates its OHLC legend at the crosshair. The chart converts pointer coordinates to prices and candle times through Lightweight Charts. A click opens the shared editor. Drawing a trendline records two distinct candle anchors, and dragging translates the full point, zone or trendline in price. Saving uses the workspace's existing persistence layer and D2 revision checks. Adopting a reference opens the same editor with its price and provenance. Changing reference visibility only changes the chart.

The candle series autoscale provider combines the visible candle range with active level bounds, valid trendline projections and plotted prices. It pads the combined span by 3% at each edge, with a positive floor. A manual vertical scale adjustment takes precedence on full charts. Edge badges pan the manual scale to hidden levels, and Fit levels or F returns to autoscale. The nearest level uses the core distance calculation at the active quote or the replay close.

Focus levels starts on for full charts and the Watch Board uses the dimmed palette. Hovering a saved line shows its distance, latest recorded touch and resolved hit rate. Signed-in tooltips read only the hovered level through the existing Supabase policies. Backtests read the run's per-level results.

Chart and Levels share the journal editor. Signed-in notes use the existing RLS-protected `journal_entries` table, with ownership tied to the parent level. Demo levels and notes use browser storage. The chart's side panel becomes a bottom sheet on mobile.

## Workspace entry and demo prices

The home page directs an authenticated user to Dashboard and offers the public demo and email sign-in to other visitors. The shared header provides symbol search with the slash shortcut and becomes bottom navigation on phones. Its index strip requests quotes without candle histories. The same freshness checks apply to the Dashboard and index strip.

`data/demo-price-baseline.csv` supplies one positive price anchor for each stock and index. Its rounded values are bundled demo data. The snapshot script overlays local Angel One closes from the latest completed session. The actual demo prices and previous closes are simulated by MockProvider. Demo levels follow that same quote series. For a price-scale check on major stocks and the index, see the [NSE quotes page](https://www.nseindia.in/?desc=Updates&symbol=RELIANCE&tstamp=130620202337) and the [Nifty 50 index page](https://niftyindices.com/indices/equity/broad-based-indices/NIFTY--50).

Dashboard rows link to the full chart and position each accepted quote on a ladder of active levels. Status tabs share the core predicates with the Watch Board. The Breakouts tab includes both breakout directions. Expanded rows use the same editor and persistence path as Levels. The daily percentage compares an accepted quote with the provider's previous close when available.

The Dashboard activity cards use RLS-scoped alert events for the current Kolkata calendar date and resolved outcome counts for the last 30 trading sessions. These records support status and learning stats; external delivery is post-v1. Demo shows labelled examples. The workspace opens in dark mode. The account menu saves the light or dark preference on the device. Both themes use flat panels, hairlines and locally hosted Inter with tabular figures from `app/theme.css`.

## Stats and historical replay

Stats reads resolved `level_outcomes` under RLS. It counts back 7, 30 or 90 Kolkata trading sessions, includes the current session once it opens, and groups outcomes using the saved level's current label, role, timeframe and symbol. Sector comes from the catalog. Zero resolved outcomes display an empty state. The demo uses a fixed example history. Stale review uses the last review date or creation date and checks the 10% distance rule with a fresh quote during the session or a labeled last close after hours.

The shared backtest panel on Stats and the symbol chart fetches historical candles from `PriceProvider` one symbol at a time. In signed-in mode the route validates the Supabase session. Demo uses the fixed MockProvider clock. The replay projects today's active level geometry at each completed candle close in the selected timeframe and passes one observation to the core state machine. A qualifying break close takes precedence. For a potential touch, an intersecting candle range contributes a contact sample at the candle timestamp. Later observations can resolve that episode. OHLC cannot recover the order of intrabar moves. The replay skips missing candles, lists gaps and excludes unresolved touches from hit rate.

Each completed run saves one row per replayed level under the existing composite owner/level foreign key and RLS. The rows share a run ID in their JSON result and capture the original level geometry, settings, counts, candle coverage and touch markers. Demo runs are stored in the browser. The replay chart shows a historical close and can show previous-day levels and pivots at the run end. Historical OI is unavailable through the current provider API. Replays do not write to live outcome history.

### Local screenshot import

The browser decodes an image into a canvas with a maximum dimension of 2,400 pixels. Two user-provided axis points define a linear mapping in core. Detect lines starts a dedicated Web Worker that loads the local OpenCV.js asset on demand, applies Canny edge detection and a probabilistic Hough transform, and returns segments. Core groups near-horizontal strokes by row. Manual clicks work independently. Calibration changes clear the preview. Only individually checked levels go through the normal save path. The image and pixel data never leave the browser.

### Review cadence and account controls

Stats and the historical replay use the core outcome rules. Live session windows use the configured exchange calendar. An active level becomes due after the account interval (14 calendar days by default) measured from review or creation. A deadline outside market hours moves to the next eligible open. A due reminder remains until reviewed or deactivated. A gap over 10% can independently surface the level. The chart link focuses the exact record, including inside the mobile sheet.

Settings exports a versioned JSON snapshot through an RLS-bound SQL function in one statement. The separate deletion function verifies the authenticated caller, matching account ID and typed confirmation, then deletes only that caller. Foreign keys remove the associated subscriptions and worker state. The browser uses the publishable key. Roll out the workspace controls migration before enabling these actions.
