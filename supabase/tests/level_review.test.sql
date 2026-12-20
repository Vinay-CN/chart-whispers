begin;
insert into auth.users (id, email) values
  ('6ea110bf-0100-4800-8000-000000000001', 'review-a@example.invalid'),
  ('6ea110bf-0100-4800-8000-000000000002', 'review-b@example.invalid');
insert into public.levels (id, user_id, symbol, kind, label, price_low, price_high, notes) values
  ('00000000-0000-4000-8000-000000000001', '6ea110bf-0100-4800-8000-000000000001', 'ABB', 'support', 'S1', 100, 100, 'Original'),
  ('00000000-0000-4000-8000-000000000002', '6ea110bf-0100-4800-8000-000000000002', 'ABB', 'support', 'S1', 200, 200, 'Other');
select '1..4';

set local role authenticated;
set local request.jwt.claim.sub = '6ea110bf-0100-4800-8000-000000000001';
do $$
begin
  perform public.save_level_review('[
    {"id":"00000000-0000-4000-8000-000000000001","expected":1,"symbol":"ABB","timeframe":"1D","kind":"support","label":"S1","low":99,"high":100},
    {"symbol":"ABB","timeframe":"1D","kind":"resistance","label":"R1","low":125,"high":130}
  ]');
  if not exists (select from public.levels where label = 'S1' and price_low = 99 and revision = 2 and notes = 'Original')
    or not exists (select from public.levels where label = 'R1' and price_high = 130 and revision = 1 and last_reviewed_at is not null)
  then raise exception 'Review did not edit and create the expected levels'; end if;

  perform public.save_level_review('[
    {"id":"00000000-0000-4000-8000-000000000001","expected":2,"symbol":"ABB","timeframe":"1D","kind":"support","label":"S1"}
  ]');
  if not exists (select from public.levels where label = 'S1' and revision = 2 and price_low = 99)
  then raise exception 'Unchanged review reset the level'; end if;
end;
$$;
select 'ok 1 - Mixed inserts, updates and unchanged reviews respect D2';

do $$
begin
  begin
    perform public.save_level_review('[
      {"id":"00000000-0000-4000-8000-000000000001","expected":2,"symbol":"ABB","timeframe":"1D","kind":"support","label":"S1","low":90,"high":90},
      {"id":"00000000-0000-4000-8000-000000000002","expected":1,"symbol":"ABB","timeframe":"1D","kind":"support","label":"S1","low":90,"high":90}
    ]');
    raise exception 'Review changed another user''s level';
  exception when raise_exception then
    if sqlerrm <> 'Review conflict' then raise; end if;
  end;
  if not exists (select from public.levels where label = 'S1' and revision = 2 and price_low = 99)
  then raise exception 'Partial batch was applied'; end if;
end;
$$;
select 'ok 2 - Cross-account changes roll back the entire review';

do $$
begin
  begin
    perform public.save_level_review('[
      {"id":"00000000-0000-4000-8000-000000000001","expected":1,"symbol":"ABB","timeframe":"1D","kind":"support","label":"S1"}
    ]');
    raise exception 'Stale revision accepted';
  exception when raise_exception then
    if sqlerrm <> 'Review conflict' then raise; end if;
  end;
  begin
    perform public.save_level_review('[
      {"symbol":"ABB","timeframe":"1D","kind":"resistance","label":"R1","low":135,"high":135}
    ]');
    raise exception 'Concurrent duplicate accepted';
  exception when raise_exception then
    if sqlerrm <> 'Review conflict' then raise; end if;
  end;
end;
$$;
select 'ok 3 - Stale revisions and concurrent inserts are rejected';

do $$
declare batch jsonb;
begin
  select jsonb_agg(jsonb_build_object('symbol', 'TEST' || n, 'timeframe', '15m', 'label', label,
    'kind', case left(label, 1) when 'S' then 'support' else 'resistance' end, 'low', 100, 'high', 100))
    into batch from generate_series(1, 230) n cross join unnest(array['S1','S2','R1','R2']) label;
  if jsonb_array_length(public.save_level_review(batch)) <> 920 then raise exception 'Truncated batch'; end if;
end;
$$;
select 'ok 4 - A 230-symbol, four-price sheet is saved in one transaction';
rollback;
