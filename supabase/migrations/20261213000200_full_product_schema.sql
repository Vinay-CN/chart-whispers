begin;

alter table public.levels add column source_timeframe text;

alter table public.user_settings
  add column distance_mode text not null default 'percent'
    check (distance_mode in ('percent', 'atr')),
  add column quiet_start time,
  add column quiet_end time,
  add column premarket_digest boolean not null default false,
  add column postmarket_summary boolean not null default false,
  add column stale_review_days integer check (stale_review_days > 0),
  add column push_enabled boolean not null default false,
  add constraint quiet_hours_pair
    check ((quiet_start is null) = (quiet_end is null));

create table public.level_alert_settings (
  level_id uuid primary key,
  user_id uuid not null,
  approach_pct numeric check (approach_pct > 0 and approach_pct < 'Infinity'::numeric),
  cooldown_min integer check (cooldown_min >= 0),
  approaching_enabled boolean not null default true,
  touched_enabled boolean not null default true,
  broken_enabled boolean not null default true,
  telegram_enabled boolean not null default true,
  push_enabled boolean not null default true,
  foreign key (level_id, user_id) references public.levels(id, user_id) on delete cascade
);

create table public.level_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  levels jsonb not null check (jsonb_typeof(levels) = 'array'),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create table public.reference_levels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  symbol text not null,
  kind text not null check (kind in
    ('pdh','pdl','weekly_high','weekly_low','monthly_high','monthly_low',
     'pivot','cpr_top','cpr_bottom','max_call_oi','max_put_oi')),
  timeframe text not null,
  price_low public.positive_price not null,
  price_high public.positive_price not null check (price_high >= price_low),
  expiry date,
  as_of timestamptz not null,
  computed_at timestamptz not null default now()
);

create table public.oi_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  symbol text not null,
  expiry date not null,
  strike public.positive_price not null,
  option_type text not null check (option_type in ('call','put')),
  open_interest numeric not null check (open_interest >= 0),
  oi_change numeric,
  captured_at timestamptz not null default now()
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null,
  user_id uuid not null,
  note text not null,
  created_at timestamptz not null default now(),
  foreign key (level_id, user_id) references public.levels(id, user_id) on delete cascade
);

create table public.backtest_runs (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null,
  user_id uuid not null,
  timeframe text not null,
  from_at timestamptz not null,
  to_at timestamptz not null check (to_at > from_at),
  result jsonb,
  created_at timestamptz not null default now(),
  foreign key (level_id, user_id) references public.levels(id, user_id) on delete cascade
);

do $$
declare tbl text;
begin
  foreach tbl in array array[
    'level_alert_settings','level_templates','push_subscriptions',
    'reference_levels','oi_snapshots','journal_entries','backtest_runs'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on public.%I from public, anon, authenticated', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', tbl);
    execute format('create policy owner_access on public.%I for all to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()))', tbl);
  end loop;
end $$;

commit;
