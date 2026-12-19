# Evidence — Stage: Build

## Sessions

| Date | Surface (CLI / IDE / Cloud / GitHub review / exec in CI) | Model | Reasoning effort | Why this model + effort | Task / prompt (short) | Result | Commit / PR / issue link |
|---|---|---|---|---|---|---|---|
| 2026-12-17 | Codex desktop (IDE), CLI | GPT-6.3 Astra | Pending owner confirmation | Interacting alert priorities, replay, and session boundaries required sequence tests. | Implement §5 and reference calculations as pure functions, tests first. | Four new suites initially failed on the missing module. All 25 tests passed after implementation, including 21 core tests. V8 measured 100% lines, statements, functions and branches in lib/core. Typecheck and lint passed. | [Tests](https://github.com/Vinay-CN/chart-whispers/commit/ccc98cc) · [Implementation](https://github.com/Vinay-CN/chart-whispers/commit/f4600eb) · [#3](https://github.com/Vinay-CN/chart-whispers/issues/3) · [#12](https://github.com/Vinay-CN/chart-whispers/issues/12) |
| 2026-12-17 | Codex desktop (IDE), CLI | GPT-6.2 Sol | Pending owner confirmation | Provider contracts, broker rate limits, and mocked session handling | Implement mock and Angel One market data providers after the core merge | All 32 Vitest tests passed. Fixtures cover the complete catalog in mock mode plus broker batching, token resolution, timestamp provenance, session expiry, candle finality and OI. Typecheck, lint and mock worker startup passed. Live broker access remains unverified. | [#6](https://github.com/Vinay-CN/chart-whispers/issues/6) · [#49](https://github.com/Vinay-CN/chart-whispers/issues/49) |
| 2026-12-17 | Codex Cloud | GPT-6.2 Sol | Medium | Implement the defined workspace flows and verify them in the browser. | Supabase magic links, anonymous demo, Levels, Dashboard and installable PWA | 35 Vitest tests and 6 production Playwright tests passed. The browser verified the saved level's exact dashboard distance, template and CSV round trips, revision behavior, and an offline reload of the demo. Production build and lint passed. Live Supabase email delivery was not exercised. | [#4](https://github.com/Vinay-CN/chart-whispers/issues/4) · [#7](https://github.com/Vinay-CN/chart-whispers/issues/7) · [#8](https://github.com/Vinay-CN/chart-whispers/issues/8) · [#15](https://github.com/Vinay-CN/chart-whispers/issues/15) |
| 2026-12-17 | Codex Cloud | GPT-6.2 Sol | High | Shared scan semantics, chart rendering, and persistent drag and resize interactions needed coordinated verification. | Build the Watch Board, chart links, sector heatmap, and saved boards from merged main. | 38 Vitest and 8 production Playwright tests passed. Near-support results matched Dashboard. Drag, resize, reload, named restore, and mobile pagination passed. Index filtering took 45 ms with 16 mounted demo charts in headless Chromium on ARM64 macOS. Build, typecheck and lint passed. Live broker performance and cross-device Supabase sync remain unverified. | [#9](https://github.com/Vinay-CN/chart-whispers/issues/9) · [#10](https://github.com/Vinay-CN/chart-whispers/issues/10) · [#30](https://github.com/Vinay-CN/chart-whispers/issues/30) |
| 2026-12-17 | Codex CLI | GPT-6.2 Sol | Medium | Diagnose the local entry point and verify navigation in the browser. | Update the scaffold checkout and add a useful home and shared navigation. | Fast-forwarded local main past the title-only scaffold. Playwright verified Try demo mode opens the seeded Dashboard. The shared header was carried forward into the owner-feedback change. | [#55](https://github.com/Vinay-CN/chart-whispers/issues/55) |
| 2026-12-18 | Codex CLI | GPT-6.2 Sol | High | Owner usage exposed issues across provider data, Dashboard edits, and responsive layouts. | Implement owner-feedback issue #55 with actual level prices, rounded demo anchors, and a less crowded workspace. | 224 catalog prices seeded. All 38 Vitest tests and 13 production Playwright tests passed, including four after captures. Four baseline captures were taken before the UI changes. Production build, typecheck, and lint passed. Signed-in email and live alert delivery were outside this verification. | [#55](https://github.com/Vinay-CN/chart-whispers/issues/55) |
| 2026-12-18 | Codex CLI | GPT-6.2 Sol | High | Match three responsive mockups while preserving scan rules, chart overlays, and layout persistence. | The owner mocked up the target screens with Claude in [docs/design](../design/README.md). Codex implemented the redesign. | 38 Vitest tests and 14 production Playwright checks passed, including three mockup captures. The browser suite exercised search, filters, chart navigation, level editing, board drag/resize and persistence, mobile layout, and offline demo reload. Lint, typecheck, and build passed. | [#57](https://github.com/Vinay-CN/chart-whispers/issues/57) |
| 2026-12-18 | Codex CLI | GPT-6.2 Sol | Medium | Implement a defined chart workflow and reuse the existing provider, level persistence and theme. | Build the full symbol chart with volume, direct level editing, reference adoption, shared ladder and journal. | 38 Vitest tests and 17 production Playwright checks passed, including desktop and mobile captures. A RELIANCE chart click saved S2 at the clicked price and surfaced it on the chart, Dashboard and Watch Board. Drag, revision, trendline, journal, reference and mobile touch checks passed. Lint, typecheck and build passed. Browser verification used MockProvider. | [#11](https://github.com/Vinay-CN/chart-whispers/issues/11) · [#28](https://github.com/Vinay-CN/chart-whispers/issues/28) · [#31](https://github.com/Vinay-CN/chart-whispers/issues/31) · [#37](https://github.com/Vinay-CN/chart-whispers/issues/37) |
| 2026-12-18 | Codex CLI | GPT-6.2 Sol | High | Historical replay, session windows, and authenticated persistence required careful checks against the core state machine. | Build Stats, stale-level review, and historical backtests on Stats and the symbol chart. | 44 Vitest tests and all 29 production Playwright checks passed. Core coverage was 99.6% lines and 99.4% branches. The demo RELIANCE 3M replay saved four level results and showed 17 touch markers, 7 respected, 18 broken and 1 unresolved. Typecheck, lint and build passed. Live brokerage and signed-in persistence were outside the browser run. | [#60](https://github.com/Vinay-CN/chart-whispers/issues/60) · [#38](https://github.com/Vinay-CN/chart-whispers/issues/38) · [#39](https://github.com/Vinay-CN/chart-whispers/issues/39) · [#40](https://github.com/Vinay-CN/chart-whispers/issues/40) |
| 2026-12-18 | Codex CLI | GPT-6.2 Sol | High | Native labels, canvas hit testing and workspace persistence needed verification across three chart surfaces. | Restyle the symbol chart, Watch Board and backtest with Lightweight Charts v5. | 44 unit tests and all 33 production Playwright checks passed. The RELIANCE test verified four native canvas labels, a crosshair legend update, and S1 drag persistence on Dashboard with one revision bump. Lint, typecheck and build passed. Captured desktop, mobile, Watch Board and backtest views. | [#63](https://github.com/Vinay-CN/chart-whispers/issues/63) · [PR #64](https://github.com/Vinay-CN/chart-whispers/pull/64) |
| 2026-12-18 | Codex CLI | GPT-6.2 Sol | Medium | This focused chart UI fix used the existing price, distance and outcome rules. | Owner usage feedback: Levels are not visible properly in charts. | 48 unit tests and 38 production Playwright checks passed. Verified distant-level fit, off-screen badges, jump-to-level, F and button reset, hover details and existing drag persistence. Lint, typecheck and build passed. Captured before and after for the symbol chart, Watch Board and backtest. | [#65](https://github.com/Vinay-CN/chart-whispers/issues/65) · [PR #66](https://github.com/Vinay-CN/chart-whispers/pull/66) |
| 2026-12-19 | Codex CLI | GPT-6.2 Sol | High | Broker authentication, rate limits, session timing, and cross-account isolation required end-to-end checks. | Connect the signed-in workspace to Angel One SmartAPI and Supabase email auth while preserving the anonymous demo. | 55 unit tests and 39 production Playwright checks passed. Lint, typecheck, build, and all three local PostgreSQL RLS checks passed. SmartAPI authenticated and returned five RELIANCE daily candles. The instrument master mapped 223 of 224 symbols and NIFTYFPI remained unavailable in the broker probe. The market was closed during verification. Supabase rejected the configured key with HTTP 401. Hosted migrations, email login, and cross-device sync await owner setup. [Demo capture](screenshots/live-supabase/demo.jpg). | [#4](https://github.com/Vinay-CN/chart-whispers/issues/4) · [#6](https://github.com/Vinay-CN/chart-whispers/issues/6) · [PR #67](https://github.com/Vinay-CN/chart-whispers/pull/67) |

## Screenshots

Level visibility comparisons: [symbol before](screenshots/levels-visibility/before-symbol.jpg) / [after](screenshots/levels-visibility/after-symbol.jpg) · [Watch Board before](screenshots/levels-visibility/before-board.jpg) / [after](screenshots/levels-visibility/after-board.jpg) · [backtest before](screenshots/levels-visibility/before-backtest.jpg) / [after](screenshots/levels-visibility/after-backtest.jpg).

[Dark symbol chart](screenshots/tv-chart/symbol-chart.png) · [Mobile chart](screenshots/tv-chart/mobile.png) · [Watch Board](screenshots/tv-chart/watch-board.png) · [Backtest chart](screenshots/tv-chart/backtest.png)

[Stats desktop](screenshots/stats/desktop.png) · [Stats mobile](screenshots/stats/mobile.png) · [RELIANCE 3M replay](screenshots/stats/backtest.png)

![Vitest V8 report for lib/core](screenshots/04-core-coverage.png)

![Demo dashboard after adding the ABB support level](screenshots/04-demo-dashboard.png)

![Watch Board with 16 mounted demo charts](screenshots/04-watch-board.png)

### Owner feedback comparisons

| View | Before | After |
|---|---|---|
| Dashboard desktop | [Before](screenshots/ux-before-after/before-dashboard-desktop.png) | [After](screenshots/ux-before-after/after-dashboard-desktop.png) |
| Dashboard mobile | [Before](screenshots/ux-before-after/before-dashboard-mobile.png) | [After](screenshots/ux-before-after/after-dashboard-mobile.png) |
| Watch Board desktop | [Before](screenshots/ux-before-after/before-board-desktop.png) | [After](screenshots/ux-before-after/after-board-desktop.png) |
| Watch Board mobile | [Before](screenshots/ux-before-after/before-board-mobile.png) | [After](screenshots/ux-before-after/after-board-mobile.png) |

### Approved mockup comparisons

| View | Owner’s Claude mockup | Codex implementation |
|---|---|---|
| Dashboard desktop | [Target](../design/dashboard-desktop.png) | [Capture](screenshots/redesign/dashboard-desktop.png) |
| Watch Board desktop | [Target](../design/watchboard-desktop.png) | [Capture](screenshots/redesign/watchboard-desktop.png) |
| Dashboard mobile | [Target](../design/dashboard-mobile.png) | [Capture](screenshots/redesign/dashboard-mobile.png) |

### Full chart page

[Desktop capture](screenshots/chart-page/desktop.png) · [Mobile capture](screenshots/chart-page/mobile.png)

## Notes

The branch started at `f7ccf14` after scaffold PRs #47 and #50 merged. Reproduce with `npm test` and `npm test -- --coverage`. V8 counted 178 lines, 227 statements, 42 functions and 260 branches. The re-export file has no executable statements.
