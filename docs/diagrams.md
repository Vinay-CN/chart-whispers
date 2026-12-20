# Core decision flow

The worker supplies inputs and persists each level decision. Each tick evaluates one level; v1 records state events and outcomes but does not deliver external notifications.

```mermaid
flowchart TD
    Tick[Tick and revision checkpoint] --> Active{Active and in session?}
    Active -- No --> Skip[Keep checkpoint]
    Active -- Yes --> Inputs[Validate quote and completed close independently]
    Inputs --> Break{Fresh armed break?}
    Break -- Yes --> Broken[Broken outcome and disarm]
    Break -- No --> Touch{New zone entry or point crossing?}
    Touch -- Yes --> Touched[Open touch episode]
    Touch -- No --> Near{Idle and within threshold?}
    Near -- Yes --> Approach[Enter approaching]
    Near -- No --> Retreat[Check open outcome and strict distance reset]
    Broken --> Cooldown{Same kind inside cooldown?}
    Touched --> Cooldown
    Approach --> Cooldown
    Cooldown -- No --> Record[Record status event]
    Cooldown -- Yes --> Save[Return checkpoint and any outcome]
    Record --> Save
    Retreat --> Save
```

A fresh close on or inside the unbroken side re-arms breaks. Distance resets alone cannot re-arm them.

## Price provider selection

```mermaid
flowchart LR
    Worker[Server or worker] --> Factory[Price provider factory]
    Factory --> Mock[Mock provider]
    Factory --> Angel[Angel One provider]
    Catalog[Local F&O catalog] --> Mock
    Catalog --> Angel
    Master[Public scrip master] --> Cache[Daily streamed instrument cache on disk]
    Cache --> Angel
    Angel --> SmartAPI[SmartAPI session, quotes and candles]
    Mock --> Core[Core rules]
    Angel --> Core
```

## Web workspace

```mermaid
flowchart LR
    Demo[Demo routes] --> Browser[Browser storage]
    Demo --> Mock[Mock market snapshot]
    Account[Signed-in routes] --> Auth[Supabase magic link]
    Account --> RLS[Supabase levels and templates with RLS]
    Account -->|Disconnected level edits| Pending[Owner-specific browser queue]
    Pending -->|Reconnect or retry| Session{Same signed-in owner?}
    Session -->|Yes| Replay[Compare and apply with RLS and row lock]
    Session -->|No| Pending
    Replay -->|Confirmed| RLS
    Replay -->|Conflict| Compare[Owner chooses a version]
    Compare -->|Recheck baseline| Replay
    Account --> Activity[Dashboard status events and outcomes with RLS]
    Sheet[Review grid, paste or CSV] --> Preview[Review preview]
    Preview --> Review[Core review changes]
    Market --> Speed[Speed review chart and suggestions]
    Speed --> Review
    Review -->|Demo batch| Browser
    Review -->|Authenticated batch| RPC[save_level_review transaction]
    RPC --> RLS
    IndexStrip[Workspace index strip] -->|Quotes only| Market
    Account --> Market[Market route with demo and authenticated modes]
    Market --> Cache[Server quote and candle caches]
    Account --> Status[Signed-in provider status]
    Status --> Cache
    Cache --> Provider[Server PriceProvider]
    Provider --> Futures[Near-month futures OI samples]
    Futures -->|Same contract and session| Delta[Change between fresh observations]
    Delta --> Dashboard
    Delta --> Chart
    Delta --> Board[Watch Board]
    Chart[Full symbol chart] --> Stream[Authenticated event stream]
    Stream --> Socket[Server SmartAPI WebSocket]
    Chart -->|Polling fallback| Market
    Mock --> Dashboard[Core-driven dashboard]
    Activity --> Dashboard
    Provider --> Dashboard
    Worker[Service worker] --> Demo
```

Telegram, Web Push and market summaries are post-v1. The `alert_events` and `level_outcomes` records shown here support v1 status and stats.

## Watch Board flow

```mermaid
flowchart LR
    Provider[PriceProvider] --> Scan[Quotes, latest closes and ATR]
    Levels[Saved active levels] --> Scan
    Scan --> Filters[Shared Dashboard and Watch Board filters]
    Filters --> Heatmap[Dashboard and Watch Board sector proximity]
    Filters --> Page[Up to 16 symbols per page]
    Page --> History[Visible-page candles and optional OI]
    History --> Charts[Lazy candlestick charts with volume and price lines]
    Page --> Grid[Desktop grid or mobile swipe list]
    Grid --> Draft[Browser draft]
    Draft --> Board[Named Supabase board or local demo board]
```


## Full symbol chart

```mermaid
flowchart LR
    Chart[Symbol chart] --> Market[PriceProvider candles, volume and quote]
    Chart --> References[Reference panel]
    Daily[Completed 1D candles] --> Source[Cached levels and source times]
    Source --> References
    Chain[Nearest option expiry] --> Fresh[Fresh maximum call and put strikes]
    Fresh --> References
    Chart --> Renderer[Dark candles, volume and native price labels]
    References --> Renderer
    Levels --> Fit[Fit price scale to candles and active levels]
    Fit --> Renderer
    Renderer --> Edges[Edge badges for manual price zoom]
    Renderer --> Tooltip[Hovered level distance and history]
    Chart --> Pointer[Chart click, anchor draw or line drag]
    References --> Confirm[Shared level editor]
    Pointer --> Confirm
    Pointer -->|Drag| Save[Workspace save]
    Confirm --> Save
    Chart --> Journal[Per-level journal]
    Save --> Levels[Supabase levels or demo storage]
    Journal --> Notes[Owned journal entries or demo storage]
    Levels --> Workspace[Dashboard, Watch Board and chart]
```

## Stats and replay

```mermaid
flowchart LR
    History[Owned level outcomes] --> Stats[Session windows and hit-rate tables]
    Levels[Current saved levels] --> Stats
    Quotes[Fresh quotes] --> Review[Stale-level review]
    Levels --> Review
    Stats --> Run[Replay panel]
    Chart[Symbol chart] --> Run
    Run --> HistoryAPI[Historical candle route]
    HistoryAPI --> Provider[Server PriceProvider]
    Provider --> Replay[Pure core state-machine replay]
    Levels --> Replay
    Replay --> Results[Counts and dark chart with touch markers]
    Results --> Save[Owned backtest runs or demo storage]
```

### Screenshot import

```mermaid
flowchart LR
  Image[Local image] --> Canvas[Canvas and two price anchors]
  Canvas --> Click[Manual line clicks]
  Canvas --> Worker[Local OpenCV.js Web Worker]
  Worker --> Rows[Horizontal row candidates]
  Rows --> Prices[Linear calibration]
  Click --> Prices
  Prices --> Confirm[Individual price confirmations]
  Confirm --> Save[Existing level save path]
```

### Account controls

```mermaid
sequenceDiagram
  actor Owner
  participant Settings
  participant DB as Supabase
  Owner->>Settings: Save review interval and distance unit
  Settings->>DB: Upsert own settings under RLS
  Owner->>Settings: Export workspace
  Settings->>DB: export_my_workspace()
  DB-->>Settings: RLS-scoped JSON
  Settings-->>Owner: Local download
  opt Confirm permanent deletion
    Owner->>Settings: Type DELETE
    Settings->>DB: delete_my_account(confirmation, expected_user)
    DB->>DB: Check auth.uid() and cascade caller deletion
    Settings-->>Owner: End local session
  end
```
