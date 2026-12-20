# chart-whispers

## Go live

Run `npm ci` from the repository root with Node.js 22 or later. Copy `.env.example` to
`.env.local` if you are setting up a new checkout. The live app uses a Supabase publishable
key and the signed-in user's session with row-level security.

| Variable | Value or where to find it |
| --- | --- |
| `PRICE_PROVIDER` | `angel` for the signed-in live workspace. The public demo always uses mock prices. |
| `ANGEL_API_KEY` | The API key for your app in the [SmartAPI dashboard](https://smartapi.angelone.in/). |
| `ANGEL_CLIENT_CODE` | Your Angel One trading account client code. |
| `ANGEL_PIN` | Your Angel One login PIN. |
| `ANGEL_TOTP_SECRET` | The Base32 setup secret from [SmartAPI TOTP setup](https://smartapi.angelone.in/enable-totp). The server generates a fresh six-digit code for login. |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL from your Supabase project's Connect dialog. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The `sb_publishable_…` key from the same project's Connect dialog or Settings → API Keys. |
| `NEXT_PUBLIC_APP_URL` | The origin you actually use in your browser. Use `http://localhost:3000` for the commands below. |
| `MARKET_TZ` | `Asia/Kolkata` for NSE. |
| `MARKET_OPEN` | NSE session opening time in `HH:mm`, default `09:15`. |
| `MARKET_CLOSE` | Closing time in `HH:mm`, default `15:30` for the cash instruments this provider tracks. Align it with the session you want to follow. |

Keep the four `ANGEL_*` values on the server. Use a different environment for a public
demo deployment and omit the broker credentials there. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [SmartAPI docs](https://smartapi.angelone.in/docs/Introduction)

### Set up your database and sign in

Run these from the repository root in order. Enter the Supabase login prompt and database
password directly in your terminal when the CLI asks.

1. Run `npx supabase login`. Finish the browser sign-in or enter the verification code.
2. After login succeeds, run `npx supabase link --project-ref YOUR_PROJECT_REF`. Find the ref in your project's Settings → General.
3. After linking succeeds, run `npx supabase db push`. Review the pending migrations before confirming.
4. In Supabase Auth, enable the Email provider, set the Site URL to your app origin, and allow `http://localhost:3000/auth/callback` under Redirect URLs. Add the corresponding callback for any deployed origin.
5. Create or invite your account in Supabase Auth → Users. Keep public sign-ups disabled for a private live workspace. For the default mail sender, use an address on the Supabase project team. The app requests magic links for existing accounts.
6. Run `npm run dev`. Open [the local sign-in page](http://localhost:3000/login), send yourself a magic link, and open it in the same browser. Save a level or board on one device and sign in on the other to verify it syncs.

An `Invalid API key` response means Supabase rejected the configured key. Recopy the
project URL and publishable key from the same project, then restart Next.js.
[Supabase CLI](https://supabase.com/docs/reference/cli/supabase-db-push) · [Magic links](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Default email limits](https://supabase.com/docs/guides/auth/auth-smtp)

### Check market data

Open [Status](http://localhost:3000/status) after signing in to see broker connection, last
live tick, cached symbol count and warnings. The Dashboard and Watch Board poll an in-memory
server cache every five seconds. The open symbol chart uses a server SmartAPI WebSocket
when ticks are available and polls every two seconds when they are unavailable. Outside the
configured market session, the app shows the latest completed close as it becomes available.
The session calendar excludes weekends and dates in `data/nse_holidays.json`.

The first live request of an exchange date can wait for the public instrument master.
The server attempts one refresh per exchange date, stores mapped rows under
`.cache/chart-whispers/` locally, and reports when it falls back to a saved copy.
Live caches and WebSocket connections are process-local. Run a single long-lived Next.js
process for the locally hosted live workspace so requests share the broker quota.

Run `npm run snapshot:prices` to save the latest completed session's Angel One closes
into the ignored `data/demo-price-snapshot.csv`. The download is paced and can take several
minutes for the full catalog. Restart the dev server to pick up the snapshot. For a
production build, run `npm run build` again before `npm start` so the seeded levels use
the new prices too. The demo falls back to the committed sample prices for missing
symbols and works without a broker account.

For a local RLS check with Docker running, run `npx supabase start`, apply the migrations
with `npx supabase migration up --local`, then run
`npx supabase test db`. The isolation test uses two fixture accounts in a rolled-back
transaction.

## Chart attribution

[Charts by TradingView](https://www.tradingview.com/). Chart Whispers uses
[TradingView Lightweight Charts™ v5](https://github.com/tradingview/lightweight-charts) under the
[Apache License 2.0](https://github.com/tradingview/lightweight-charts/blob/v5.4.0/LICENSE).
See the upstream [NOTICE](https://github.com/tradingview/lightweight-charts/blob/v5.4.0/NOTICE).

### Daily review and chart imports

Choose Levels → Review for a virtual grid covering the full catalog. Existing active levels carry forward by timeframe. Use Needs attention to review tracked rows, or select a sector to confirm it as unchanged. Paste from Excel or Sheets with Ctrl/Cmd + K. The preview shows changes before saving. Blank cells preserve existing prices. A symbol can also have a range such as `1400–1410`. The Review CSV contains Symbol, S1, S2, R1 and R2. Use the separate Levels CSV for full records.

In speed mode press 1, 2, 3 or 4 for S1, S2, R1 or R2 and click a price. A accepts the selected suggestion, U confirms unchanged levels, and Enter advances. Press ? for help, / to search, or [ and ] to change Watch Board pages. On the full chart, S and R start a level, F fits all levels, and 1–5 select the timeframe.

For screenshots, choose Import screenshot on Levels and select a local image with a linear price axis. Click two distinct axis marks and enter their prices. Click lines manually or use Detect lines, then check each price to save. The image stays in the browser. Run `npm ci` after updating dependencies. The dev and build scripts prepare the locally served OpenCV.js file. Apply the level review migration before using signed-in review.

### Review and data controls

Open Settings from the account menu. Set a review interval in days and choose percent or ATR. Stats groups resolved outcomes across 7, 30 or 90 market sessions. Review links open the matching level. Backtests replay the current levels on past candles and describe their historical behavior only.

**Export all data** downloads `chart-whispers.json` with `schema: 1`, an ISO export time, a demo flag and arrays for levels, settings, boards, alert events, outcomes, journal entries, templates and backtest runs. Live exports use database column names and include reference, OI and per-level settings rows. Credentials, device secrets and worker checkpoints are excluded. Demo exports use the browser's saved records and example activity. Keep the file private.

Apply the workspace-controls migration before using live export or deletion. To permanently erase a signed-in account, type DELETE and press the confirmation button. This removes the account, records, subscriptions and worker checkpoints. Downloaded backups remain on your device.

### Offline edits and rollout

Apply the three migrations for signed-in review, account controls and offline levels in timestamp order with `npx supabase db push` on the linked project. An already deployed hosted project needs these functions before the new controls will work. The public demo uses local storage and needs no database setup.

A signed-in tab can queue level additions, edits and deletions on a trusted device. Reconnect using the same account to sync. If the record changed elsewhere, compare the two versions before deciding which to keep. Resolve pending changes before a bulk review or export. Clearing site data removes unsynced drafts. The installed demo can reopen visited charts offline. Signed-in navigation, bulk review, settings, journal, board and backtest saves need connectivity.

The app reads live Stats from recorded outcomes. Historical replays are separate. This build does not start a background collector for new live outcomes. Without a configured history producer, a new account shows an empty rate.
