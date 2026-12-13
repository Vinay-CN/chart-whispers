# 01 — Understand

**Project:** Chart Whispers
**Stage:** 1 of 8 (Understand)
**Author:** <your name> · **Date:** 2026-12-13

## 1. Problem statement

As an F&O trader in Indian markets, I mark support and resistance (S/R) levels on charts every day. Those levels are my trading plan, but they live inside whichever chart app I happened to draw them in. They disappear, they don't follow me from laptop to phone, and nothing watches them for me. So my analysis gets lost, I can't quickly see which stocks are near my levels, and I have to stare at screens so I don't miss a move.

**Chart Whispers stores my levels in one place, shows which stocks are near them, and tells me when price gets close, on any device, for free.**

## 2. Who it's for

- **Primary user:** me, a solo retail trader in NSE F&O stocks who does chart analysis daily and trades through Groww.
- **Similar users:** retail traders who draw manual S/R levels and track many F&O stocks without a paid terminal.

## 3. The four pain points

| # | Pain point | What it costs me today |
|---|---|---|
| 1 | **Lines disappear.** Levels I draw are gone the next day. | I redo the same analysis, or trade without my plan. |
| 2 | **No sync between laptop and phone.** | Levels drawn on the laptop are useless when I'm away from it. |
| 3 | **No way to scan.** I can't ask "which stocks are near my levels now?" | I open charts one by one and miss setups in stocks I didn't check. |
| 4 | **I have to keep watching.** Nothing tells me when price nears a level. | Screen time, stress, and late reactions to breakouts or support tests. |

**Extra need:** a **split-screen board** of only the stocks near breakout or support. Charts should be resizable and rearrangeable, and optionally grouped by sector.

## 4. A day in the life

### Before
- **Evening / pre-market:** analyse charts, draw S1/S2/R1/R2 on several F&O stocks.
- **Next morning:** open the chart app, and some or all of the lines are gone. Redraw the important ones from memory.
- **Market hours (9:15 onward):** flip through stocks one at a time to check which are near levels.
- **Away from the laptop:** the phone app doesn't have the levels, so I'm either blind or guessing.
- **Result:** missed moves, repeated work, too much screen time.

### After (with Chart Whispers)
- **Evening:** enter levels once, by typing S1/S2/R1/R2 or clicking on a chart. They're saved to the cloud.
- **Morning:** the same levels are on the laptop and the phone.
- **Market hours:** the dashboard lists every stock sorted by distance to its nearest level. The Watch Board shows only the stocks near breakout or support, as a grid grouped by sector.
- **Away from screens:** a Telegram message arrives: "TATASTEEL approaching R1, 0.3% away". I look only when it matters.
- **Over weeks:** the stats page shows how often my levels hold, so I learn which of my reads are reliable.

## 5. Success metrics

| Metric | Target | How to verify |
|---|---|---|
| Levels lost | **0 saved levels lost** | Save single-price levels and zones, reload, sign in on the second device, and check again the next day. Compare the saved symbols, labels, and prices with the originals. |
| Cross-device sync | **≤ 5 s after refreshing the phone** | Using the same account on both devices, save a change on the laptop. Start timing when you refresh the phone and stop when it displays the updated level. |
| Alert latency | **Draft target of ≤ 60 s** | During market hours, use a controlled price feed to move a stock into the approach band. Record the price change, the first qualifying worker poll, and delivery to the Telegram chat. The owner still needs to confirm which timestamp starts the timer. |
| Scan speed | Rank **200 F&O stocks in < 5 s** | Use mock data with at least one active level per symbol. Time from opening the dashboard to seeing all 200 results ranked by distance to the nearest active level. |
| Watch Board | **16 live mini charts**. Interaction target pending. | With 16 tiles updating on the test laptop, time from changing a filter to seeing the resulting tile set. Confirm the device, browser, and acceptable delay before scoring. |
| Alert noise | **0 repeat alerts** for the same level and alert kind within the configured cooldown | Replay price oscillations around a level during market hours. Compare Telegram delivery timestamps for each level and alert kind. |
| Level entry time | Save **S1, S2, R1, and R2 in < 30 s** | Start timing on the Levels screen with the symbol selected and all four prices ready. Stop when the fourth level is saved. |
| Cost | **₹0 per month** | Check recurring costs for app hosting, database and auth, price data, worker hosting, and Telegram delivery. |

## 6. Non-goals

- No order placement, trading automation, or broker execution.
- No buy/sell signals or advice. Alerts describe price vs. my own levels only.
- No paid data, hosting or tools.
- Not a full charting platform (no indicators library or drawing toolbox beyond levels).
- No AI import of levels from screenshots in v1 (idea for later).

## 7. Why existing tools don't solve it

| Option | What it does well | Why it doesn't solve my problem |
|---|---|---|
| Broker chart apps (e.g. Groww) | Convenient, free with the account | Drawings are tied to that chart view. No screener on my own levels. No alert when price nears a line I drew. |
| TradingView | Great charts, saved drawings, price alerts | Alerts are per symbol and capped on the free plan. No "show me every stock near my levels" view. No multi-chart grid filtered by my levels. |
| Stock screeners (e.g. Chartink) | Scan many stocks by formula | Scan indicators and formulas, not *my* hand-drawn levels. |
| Spreadsheet of levels | Free, syncs if cloud-based | No live prices, charts or alerts. Manual and error-prone. |
| Broker price alerts | Native notifications | One price at a time, set by hand per stock. No zones. No break-on-close logic. Not cross-broker. |

**The gap:** no free tool treats **my own levels as the data** and builds the scan, the multi-chart board and the alerts on top of them.

## 8. Owner assumptions and test conditions

- [ ] Number of stocks I track daily: **~20–50**, from the ~200 F&O list
- [ ] Main timeframe for levels: **daily** (some intraday 15-min)
- [ ] Levels per stock: usually **2 supports + 2 resistances**, sometimes zones
- [ ] Devices: **one laptop + one phone**. Confirm the laptop, phone OS, and browsers for sync testing.
- [ ] Alerts wanted: **market hours only**, on approach, touch, and break on candle close
- [ ] Price data: free via Angel One SmartAPI (trading stays on Groww)
- [ ] Alert timing: confirm whether the 60-second target starts at the price change or the first qualifying worker poll. The worker polls every 60 seconds, so measuring from the price change includes the wait for the next poll.
- [ ] Watch Board: confirm the test laptop and browser, the interaction to measure, and the maximum acceptable delay with 16 charts.
- [ ] Confirm the remaining draft targets in section 5 and any changes to their test conditions.

## 9. Risks found during Understand

- **Live data access:** the free API needs an Angel One account and a login that has to be renewed every day. Mitigation: mock feed first, provider interface, re-login handled in the worker.
- **Alert spam** when price hovers at a level. Mitigation: cooldown and hysteresis rules (AGENTS.md §5).
- **Chart performance** with many charts on screen. Mitigation: 16-chart cap, lazy loading, throttled updates.
- **Market timings can change.** Mitigation: configurable session times and a holiday file.
