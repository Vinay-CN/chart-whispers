begin;

create domain public.positive_price as numeric
  check (value > 0 and value < 'Infinity'::numeric);

create table public.levels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  symbol text not null,
  kind text not null check (kind in ('support','resistance','trendline')),
  trend_role text check (trend_role in ('support','resistance')),
  revision integer not null default 1 check (revision >= 1),
  label text,
  price_low public.positive_price not null,
  price_high public.positive_price not null check (price_high >= price_low),
  t1 timestamptz, p1 public.positive_price,
  t2 timestamptz, p2 public.positive_price,
  timeframe text not null default '1d',
  notes text, tags text[],
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_reviewed_at timestamptz,
  check ((kind = 'trendline') = (trend_role is not null)),
  check (kind <> 'trendline' or
    (t1 is not null and t2 is not null and t1 < t2 and p1 is not null and p2 is not null)),
  unique (id, user_id)
);

create table public.alert_events (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null, user_id uuid not null,
  kind text not null check (kind in ('approaching','touched','broken')),
  price public.positive_price not null,
  fired_at timestamptz not null default now(),
  delivery_status text not null default 'unknown' check (delivery_status in ('sent','failed','unknown')),
  foreign key (level_id, user_id) references public.levels(id,user_id) on delete cascade
);

create table public.level_outcomes (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null, user_id uuid not null,
  result text not null check (result in ('respected','broken')),
  recorded_at timestamptz not null default now(),
  foreign key (level_id, user_id) references public.levels(id,user_id) on delete cascade
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null, filters jsonb, layout jsonb,
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users on delete cascade,
  approach_pct numeric not null default 0.5 check (approach_pct > 0 and approach_pct < 'Infinity'::numeric),
  cooldown_min integer not null default 30 check (cooldown_min >= 0),
  telegram_chat_id text, alerts_enabled boolean not null default true
);

create table public.level_state (
  level_id uuid primary key references public.levels on delete cascade,
  revision integer not null check (revision >= 1),
  state text not null default 'idle' check (state in ('idle','approaching','touched','broken')),
  last_price public.positive_price, last_price_at timestamptz,
  quote_time_source text check (quote_time_source in ('exchange','fetch')),
  last_candle_close_at timestamptz, open_touch_at timestamptz,
  last_sent jsonb not null default '{}' check (jsonb_typeof(last_sent) = 'object'),
  check ((last_price is null) = (last_price_at is null)
     and (last_price is null) = (quote_time_source is null))
);

alter table public.level_state enable row level security;
revoke all on public.level_state from public, anon, authenticated;
grant select, insert, update, delete on public.level_state to service_role;

do $$
declare tbl text;
begin
  foreach tbl in array array['levels','alert_events','level_outcomes','boards','user_settings'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on public.%I from public, anon, authenticated', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', tbl);
    execute format('create policy owner_access on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', tbl);
  end loop;
end $$;

create function public.set_level_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'trendline' and new.t1 > new.t2 then
    select new.t2, new.p2, new.t1, new.p1 into new.t1, new.p1, new.t2, new.p2;
  end if;
  if tg_op = 'INSERT' then
    new.revision := 1;
  else
    new.revision := old.revision;
    if row(new.price_low,new.price_high,new.t1,new.p1,new.t2,new.p2,new.kind,new.timeframe,new.trend_role)
       is distinct from
       row(old.price_low,old.price_high,old.t1,old.p1,old.t2,old.p2,old.kind,old.timeframe,old.trend_role) then
      new.revision := old.revision + 1;
    end if;
  end if;
  return new;
end $$;

create trigger set_level_revision before insert or update on public.levels
for each row execute function public.set_level_revision();

-- Only this trigger and the service-role worker may initialize a checkpoint.
create function public.reset_level_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.revision <> old.revision or new.active <> old.active then
    insert into public.level_state (level_id, revision, last_candle_close_at)
      values (new.id, new.revision, statement_timestamp())
    on conflict (level_id) do update set
      revision = excluded.revision, state = 'idle', last_price = null, last_price_at = null,
      quote_time_source = null, last_candle_close_at = excluded.last_candle_close_at,
      open_touch_at = null;
  end if;
  return null;
end $$;

revoke all on function public.reset_level_state() from public, anon, authenticated;
create trigger reset_level_state after insert or update on public.levels
for each row execute function public.reset_level_state();

commit;
