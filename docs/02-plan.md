# 02 — Plan

Chart Whispers is now planned as the full product in [AGENTS.md](../AGENTS.md). The scaffold is complete. Day ranges below count remaining solo work days from the next build day and can expand as needed. Phase exit criteria govern progress.

## Phased milestones

| Days from next build day | Phase | Exit criteria |
|---|---|---|
| 1–12 | Phase 1 · Core loop | Prove broker access and full-list polling, complete auth and RLS, seed all 230 stocks, implement tested level rules and providers, levels CRUD and CSV, dashboard, full chart, Watch Board and Telegram alerts. Meet sync, scan, board and alert metrics in Understand. |
| 13–24 | Phase 2 · Power features | Add screenshot import with calibrated confirmation, cross-timeframe copying, templates, 5m/15m/1h/1D/1W charts, reference levels and adoption, %/ATR mode, sector heatmap, OI and expiry context, Web Push, per-level alert settings, quiet hours, digests and summary. Validate source freshness and notification behavior. |
| 25–34 | Phase 3 · Learning and polish | Add journal, detailed stats, stale review reminders and historical backtests. Finish offline PWA, dark mode, shortcuts, full data export and account deletion. Complete end-to-end tests, CI, security review, docs, eight-stage evidence, free Vercel demo and release. |
| 35 onward as needed | Release fixes | Close any failed acceptance criterion or access blocker, then tag v1.0.0. There is no fixed deadline. |

## Early risk tests

| Risk | Experiment | Pass condition and recovery |
|---|---|---|
| Live prices and candles | Start on day 1. Check official SmartAPI documentation for batching and rate limits, authenticate on the first NSE session, and fetch LTP plus daily and 15-minute candles. Verify symbol mapping and test expiry recovery and the full 230-symbol workload. | Prove login, relogin and full-list polling inside the 60-second worker interval and documented limits. If access, credentials or coverage fail, record the exact blocker and retry during the next session. Keep building and demoing with MockProvider while the live gate is open. |
| Alert reliability | On days 1–3, replay a deterministic price and candle sequence through the alert rules and a test Telegram chat. Include oscillation, an unfinished candle, a holiday, an expired cooldown, a worker restart and a transient send failure. Record price-change, poll and delivery timestamps. | Zero repeated same-kind alerts for the same level within cooldown, zero out-of-session sends, and delivery within 60 seconds of the qualifying poll. Record the pre-poll wait separately. If the gate fails, isolate transition, persistence and delivery failures and replay the same sequence before enabling live notifications. |
| Performance with 16 charts | On days 2–3, build a lightweight-charts grid with 16 realistic candle series, level lines and zones. Feed a price update every 3 seconds and time repeated filter changes on the owner laptop. Record the device, browser and timings. | Matching tiles appear within 1 second. If they take longer, profile chart mounting and updates, then rerun with viewport-based mounting, retained chart instances and batched updates. Keep the 16-chart limit and repeat the benchmark against the real board. |

Run one feature branch and PR per checkpoint. Write tests before changing pure core logic. Record results and evidence with linked issues.

## GitHub backlog

The existing core-loop issues remain open. New issues cover the expanded scope below.

| Issue | Label |
|---|---|
| [Import levels from a screenshot](https://github.com/Vinay-CN/chart-whispers/issues/22) | `ui` |
| [Copy levels across timeframes](https://github.com/Vinay-CN/chart-whispers/issues/23) | `ui` |
| [Save and apply level templates](https://github.com/Vinay-CN/chart-whispers/issues/24) | `ui` |
| [Calculate previous day, weekly and monthly reference highs and lows](https://github.com/Vinay-CN/chart-whispers/issues/25) | `core` |
| [Calculate classic pivots and CPR reference levels](https://github.com/Vinay-CN/chart-whispers/issues/26) | `core` |
| [Calculate current-expiry maximum call and put OI strikes](https://github.com/Vinay-CN/chart-whispers/issues/27) | `core` |
| [Display and adopt reference levels](https://github.com/Vinay-CN/chart-whispers/issues/28) | `ui` |
| [Add percent and ATR distance modes](https://github.com/Vinay-CN/chart-whispers/issues/29) | `core` |
| [Build sector proximity heatmap](https://github.com/Vinay-CN/chart-whispers/issues/30) | `ui` |
| [Support five chart timeframes](https://github.com/Vinay-CN/chart-whispers/issues/31) | `ui` |
| [Deliver Web Push notifications](https://github.com/Vinay-CN/chart-whispers/issues/32) | `worker` |
| [Configure alerts per level](https://github.com/Vinay-CN/chart-whispers/issues/33) | `ui` |
| [Apply quiet hours to notifications](https://github.com/Vinay-CN/chart-whispers/issues/34) | `worker` |
| [Send a pre-market digest](https://github.com/Vinay-CN/chart-whispers/issues/35) | `worker` |
| [Send a post-market summary](https://github.com/Vinay-CN/chart-whispers/issues/36) | `worker` |
| [Add per-level journal entries](https://github.com/Vinay-CN/chart-whispers/issues/37) | `ui` |
| [Break down level statistics by timeframe and sector](https://github.com/Vinay-CN/chart-whispers/issues/38) | `ui` |
| [Remind me to review stale levels](https://github.com/Vinay-CN/chart-whispers/issues/39) | `worker` |
| [Backtest my levels on historical candles](https://github.com/Vinay-CN/chart-whispers/issues/40) | `core` |
| [Show expiry badges, lot size and OI change](https://github.com/Vinay-CN/chart-whispers/issues/41) | `ui` |
| [Make the PWA work offline](https://github.com/Vinay-CN/chart-whispers/issues/42) | `ui` |
| [Add dark mode](https://github.com/Vinay-CN/chart-whispers/issues/43) | `ui` |
| [Add keyboard shortcuts](https://github.com/Vinay-CN/chart-whispers/issues/44) | `ui` |
| [Export all account data and delete the account](https://github.com/Vinay-CN/chart-whispers/issues/45) | `infra` |
