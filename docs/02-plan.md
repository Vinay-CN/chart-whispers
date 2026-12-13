# 02 — Plan

Chart Whispers has 20 solo build days. The acceptance targets come from [Understand §5](01-understand.md#5-success-metrics), and [AGENTS.md](../AGENTS.md) defines the MVP. Start with deterministic mock data so the dashboard, board, and judge demo can progress while live access is being verified.

## Milestones

| Days | Milestone | Exit criteria |
|---|---|---|
| 1–3 | Foundation and risk tests | Scaffold the app and CI, sketch architecture and data ownership, and start the three experiments below. Book the first open NSE session for the broker test. |
| 4–7 | Levels and dashboard | Finish Supabase migrations and account isolation, seed 230 symbols, implement and test scan rules, build levels CRUD and CSV, and rank the full fixture in under 5 seconds. Verify laptop-to-phone sync and recheck saved levels the next day. |
| 8–11 | Charts and Watch Board | Implement full-chart level editing, board filters, mini charts, presets, drag/resize, sector groups, saved boards and the mobile swipe list. Repeat the 16-chart benchmark on the owner laptop. |
| 12–15 | Alerts and stats | Complete SmartAPI integration, tested alert/session/outcome rules, Telegram worker, settings and stats. Replay duplicate and restart scenarios, then time a real Telegram delivery. |
| 16–18 | Integration and demo | Finish PWA install, Playwright journeys, coverage, regression evidence, PR CI and scheduled checks. Deploy the public Vercel mock demo and smoke-test it from a fresh browser. |
| 19–20 | Release and contingency | Reserve time to fix failed gates. Review the diff and evidence, verify ₹0 recurring cost, record screenshots and device timings, and publish v1.0.0 with run instructions and the demo URL. |

## Early risk tests

| Risk | Experiment | Pass condition and recovery |
|---|---|---|
| Live prices and candles | Start on day 1. Check official SmartAPI documentation for batching and rate limits, authenticate on the first NSE session, and fetch LTP plus daily and 15-minute candles. Verify symbol mapping and test expiry recovery and the full 230-symbol workload. | Prove login, relogin and full-list polling inside the 60-second worker interval and documented limits. If access, credentials or coverage fail, record the exact blocker and retry during the next session. Keep building and demoing with MockProvider while the live gate is open. |
| Alert reliability | On days 1–3, replay a deterministic price and candle sequence through the alert rules and a test Telegram chat. Include oscillation, an unfinished candle, a holiday, an expired cooldown, a worker restart and a transient send failure. Record price-change, poll and delivery timestamps. | Zero repeated same-kind alerts for the same level within cooldown, zero out-of-session sends, and delivery within 60 seconds of the qualifying poll. Record the pre-poll wait separately. If the gate fails, isolate transition, persistence and delivery failures and replay the same sequence before enabling live notifications. |
| Performance with 16 charts | On days 2–3, build a lightweight-charts grid with 16 realistic candle series, level lines and zones. Feed a price update every 3 seconds and time repeated filter changes on the owner laptop. Record the device, browser and timings. | Matching tiles appear within 1 second. If they take longer, profile chart mounting and updates, then rerun with viewport-based mounting, retained chart instances and batched updates. Keep the 16-chart limit and repeat the benchmark against the real board. |

Run one feature branch and PR per checkpoint. Write tests before changing pure core logic. Record results and evidence with the linked issues, including any failed gate still open at release review.

## GitHub backlog

| Issue | Label |
|---|---|
| [#2 Scaffold the app, test runner, and PR CI](https://github.com/Vinay-CN/chart-whispers/issues/2) | `infra` |
| [#3 Define and test level geometry and scan rules](https://github.com/Vinay-CN/chart-whispers/issues/3) | `core` |
| [#4 Set up Supabase auth, schema, and row isolation](https://github.com/Vinay-CN/chart-whispers/issues/4) | `infra` |
| [#5 Seed the F&O universe and build the mock price provider](https://github.com/Vinay-CN/chart-whispers/issues/5) | `core` |
| [#6 Prove SmartAPI access and implement the Angel One provider](https://github.com/Vinay-CN/chart-whispers/issues/6) | `core` |
| [#7 Manage levels and CSV on laptop and phone](https://github.com/Vinay-CN/chart-whispers/issues/7) | `ui` |
| [#8 Build the ranked dashboard and shared filters](https://github.com/Vinay-CN/chart-whispers/issues/8) | `ui` |
| [#9 Build the Watch Board and measure 16-chart performance](https://github.com/Vinay-CN/chart-whispers/issues/9) | `ui` |
| [#10 Add Watch Board layouts, sector groups, and saved boards](https://github.com/Vinay-CN/chart-whispers/issues/10) | `ui` |
| [#11 Add the full candle chart and direct level editing](https://github.com/Vinay-CN/chart-whispers/issues/11) | `ui` |
| [#12 Test alert transitions, market sessions, and level outcomes](https://github.com/Vinay-CN/chart-whispers/issues/12) | `core` |
| [#13 Deliver reliable market-hours Telegram alerts](https://github.com/Vinay-CN/chart-whispers/issues/13) | `worker` |
| [#14 Add alert settings and level hit-rate stats](https://github.com/Vinay-CN/chart-whispers/issues/14) | `ui` |
| [#15 Make Chart Whispers installable as a PWA](https://github.com/Vinay-CN/chart-whispers/issues/15) | `ui` |
| [#16 Verify MVP end to end and add scheduled checks](https://github.com/Vinay-CN/chart-whispers/issues/16) | `infra` |
| [#17 Write setup and architecture docs and complete contest evidence](https://github.com/Vinay-CN/chart-whispers/issues/17) | `docs` |
| [#18 Deploy the free demo and publish v1.0.0](https://github.com/Vinay-CN/chart-whispers/issues/18) | `infra` |
