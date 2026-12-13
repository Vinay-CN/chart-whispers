# Chart Whispers diagrams

These four views share the runtime boundaries and definitions in the [architecture](ARCHITECTURE.md). The worker sequence follows one successful notification.

## 1. System architecture

```mermaid
flowchart LR
    browser["Laptop or phone · Next.js PWA"]
    server["Next.js server routes · Vercel"]
    auth["Supabase Auth"]
    db[("Supabase Postgres · RLS")]
    worker["Node worker · 60 s poll"]
    provider["PriceProvider interface"]
    angel["Angel adapter · SmartAPI"]
    mock["Seeded MockProvider"]
    core["Pure level and alert rules"]
    tg["Telegram Bot API"]
    chat["Owner chat"]
    push["Web Push · VAPID"]
    vision["Browser screenshot calibration and line detection"]
    references["Reference calculations and OI snapshots"]
    historical["Historical candle backtests"]
    browser -->|sign in| auth
    browser -->|user JWT and anon key| db
    browser -->|quotes and candles| server
    browser -->|rank and filter| core
    server --> provider
    worker --> provider
    provider --> angel
    provider --> mock
    worker -->|evaluate tick| core
    worker <-->|levels, settings, events and outcomes| db
    worker -->|message and chart link| tg
    tg --> chat
    worker --> push
    push --> browser
    browser --> vision
    provider --> references
    references --> db
    browser --> historical
    historical --> core
    historical --> db
```

## 2. One worker tick

```mermaid
sequenceDiagram
    participant W as Worker
    participant DB as Supabase
    participant P as PriceProvider
    participant C as Pure core
    participant T as Telegram
    participant U as Owner chat
    W->>C: Check current time, session and holidays
    alt Market closed
        C-->>W: End tick
    else Market open
        W->>DB: Read enabled users, active levels, settings and prior state
        W->>P: Fetch batched LTP and candles for required timeframes
        P-->>W: Prices and candle observations
        loop Each eligible level
            W->>C: Evaluate observations with prior state and settings
            C-->>W: Next state, outcome and notification eligibility
            W->>DB: Commit checkpoint, outcome and any reserved event (unknown)
            opt Eligible notification and connected chat
                W->>T: Send event, level, LTP, distance and chart link
                T-->>W: Message accepted
                W->>DB: Mark event sent
                T-->>U: Deliver message
            end
        end
    end
```

## 3. Alert state per level

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> touched: first observation in zone or observed crossing
    idle --> broken: fresh qualifying break
    approaching --> broken: fresh qualifying break
    idle --> approaching: distance at or below approach_pct
    approaching --> touched: enters zone or crosses single price
    touched --> broken: completed candle closes beyond edge
    approaching --> idle: distance above reset boundary
    touched --> idle: distance above reset boundary
    broken --> idle: distance above reset boundary
    note right of approaching
        Reset boundary = 2 times approach_pct.
        Equality does not reset the state.
    end note
    note right of touched
        Cooldown is per level and event kind.
        Suppress repeat sends inside cooldown_min.
    end note
```

This shows the ordinary progression. For support, a break closes below the low edge. For resistance, it closes above the high edge. [Rules A1–A4](../AGENTS.md#boundary-cases-and-precedence) cover skipped states, simultaneous conditions and how cooldown interacts with state and outcomes.

## 4. Data model

```mermaid
erDiagram
    AUTH_USERS ||--o{ LEVELS : owns
    AUTH_USERS ||--o{ PUSH_SUBSCRIPTIONS : owns
    AUTH_USERS ||--o{ LEVEL_TEMPLATES : owns
    AUTH_USERS ||--o{ REFERENCE_LEVELS : caches
    AUTH_USERS ||--o{ OI_SNAPSHOTS : caches
    AUTH_USERS ||--o{ BACKTEST_RUNS : owns
    AUTH_USERS ||--o{ JOURNAL_ENTRIES : owns
    LEVELS ||--o| LEVEL_ALERT_SETTINGS : configures
    LEVELS ||--o{ JOURNAL_ENTRIES : documents
    LEVELS ||--o{ BACKTEST_RUNS : evaluates
    AUTH_USERS ||--o{ ALERT_EVENTS : owns
    AUTH_USERS ||--o{ LEVEL_OUTCOMES : owns
    AUTH_USERS ||--o{ BOARDS : saves
    AUTH_USERS ||--o| USER_SETTINGS : configures
    LEVELS ||--o{ ALERT_EVENTS : generates
    LEVELS ||--o{ LEVEL_OUTCOMES : records
    LEVELS ||--|| LEVEL_STATE : checkpoints
    AUTH_USERS {
        uuid id PK
    }
    LEVELS {
        uuid id PK
        uuid user_id FK
        text symbol
        text kind
        text trend_role
        int revision
        text label
        numeric price_low
        numeric price_high
        timestamptz t1
        numeric p1
        timestamptz t2
        numeric p2
        text timeframe
        text notes
        text source_timeframe
        text_array tags
        boolean active
        timestamptz created_at
        timestamptz last_reviewed_at
    }
    ALERT_EVENTS {
        uuid id PK
        uuid level_id FK
        uuid user_id
        text kind
        numeric price
        text delivery_status
        timestamptz fired_at
    }
    LEVEL_OUTCOMES {
        uuid id PK
        uuid level_id FK
        uuid user_id
        text result
        timestamptz recorded_at
    }
    LEVEL_STATE {
        uuid level_id PK,FK
        int revision
        text state
        numeric last_price
        timestamptz last_price_at
        text quote_time_source
        timestamptz last_candle_close_at
        timestamptz open_touch_at
        jsonb last_sent
    }
    LEVEL_ALERT_SETTINGS {
        uuid level_id PK,FK
        uuid user_id FK
        numeric approach_pct
        int cooldown_min
        boolean approaching_enabled
        boolean touched_enabled
        boolean broken_enabled
        boolean telegram_enabled
        boolean push_enabled
    }
    LEVEL_TEMPLATES {
        uuid id PK
        uuid user_id FK
        text name
        jsonb levels
    }
    PUSH_SUBSCRIPTIONS {
        uuid id PK
        uuid user_id FK
        text endpoint
        text p256dh
        text auth_secret
    }
    REFERENCE_LEVELS {
        uuid id PK
        uuid user_id FK
        text symbol
        text kind
        text timeframe
        numeric price_low
        numeric price_high
        date expiry
        timestamptz as_of
    }
    OI_SNAPSHOTS {
        uuid id PK
        uuid user_id FK
        text symbol
        date expiry
        numeric strike
        text option_type
        numeric open_interest
        numeric oi_change
    }
    JOURNAL_ENTRIES {
        uuid id PK
        uuid level_id FK
        uuid user_id FK
        text note
        timestamptz created_at
    }
    BACKTEST_RUNS {
        uuid id PK
        uuid level_id FK
        uuid user_id FK
        text timeframe
        timestamptz from_at
        timestamptz to_at
        jsonb result
    }
    BOARDS {
        uuid id PK
        uuid user_id
        text name
        jsonb filters
        jsonb layout
        timestamptz updated_at
    }
    USER_SETTINGS {
        uuid user_id PK
        numeric approach_pct
        int cooldown_min
        text telegram_chat_id
        boolean alerts_enabled
        text distance_mode
        time quiet_start
        time quiet_end
        boolean premarket_digest
        boolean postmarket_summary
        int stale_review_days
        boolean push_enabled
    }
```

Ownership lines show the RLS boundary. The settings row can be created on first use. LEVELS.tags represents a Postgres text array. The browser cannot access LEVEL_STATE. ALERT_EVENTS stores the delivery result.

Every added user-owned table uses RLS. Level-linked rows require both the owner ID and parent level ID to match. Reference and OI rows are caches, and screenshot candidates remain in the browser until confirmation.
