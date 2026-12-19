begin;

-- One sheet is one transaction. Keep the caller's RLS and the existing D2
-- revision/checkpoint triggers. Never accept a user id from a client.
create function public.save_level_review(changes jsonb) returns jsonb
  language plpgsql security invoker set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  cell record;
  saved_id uuid;
  saved_ids uuid[] := '{}';
begin
  if owner_id is null or changes is null or jsonb_array_length(changes) not between 1 and 5000 then
    raise exception 'Invalid review batch';
  end if;
  -- Prevent two concurrent reviews from creating the same previously empty cell.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
  for cell in
    select * from jsonb_to_recordset(changes)
      as x(id uuid, expected integer, symbol text, timeframe text, label text, kind text, low numeric, high numeric)
      order by id
  loop
    if cell.id is null then
      if cell.label not in ('S1', 'S2', 'R1', 'R2') or cell.label is null
        or cell.kind <> (case left(cell.label, 1) when 'S' then 'support' else 'resistance' end)
        or lower(cell.timeframe) not in ('5m','15m','1h','1d','1w')
        or exists (select from public.levels where user_id = owner_id and active
          and symbol = cell.symbol and lower(timeframe) = lower(cell.timeframe)
          and upper(trim(label)) = cell.label)
      then
        raise exception 'Review conflict';
      end if;
      insert into public.levels(user_id, symbol, timeframe, label, kind, price_low, price_high, last_reviewed_at)
        values(owner_id, cell.symbol, cell.timeframe, cell.label, cell.kind, cell.low, cell.high, statement_timestamp())
        returning id into saved_id;
    else
      update public.levels set
        price_low = coalesce(cell.low, price_low), price_high = coalesce(cell.high, price_high),
        last_reviewed_at = statement_timestamp()
      where user_id = owner_id and id = cell.id and active and revision = cell.expected
        and symbol = cell.symbol and coalesce(label, 'Custom') = cell.label
        and kind = cell.kind and lower(timeframe) = lower(cell.timeframe)
        and (kind <> 'trendline' or (cell.low is null and cell.high is null))
      returning id into saved_id;
      if not found then raise exception 'Review conflict'; end if;
    end if;
    saved_ids := array_append(saved_ids, saved_id);
  end loop;
  return (select jsonb_agg(l) from public.levels l where l.user_id = owner_id and l.id = any(saved_ids));
end;
$$;

revoke all on function public.save_level_review(jsonb) from public, anon;
grant execute on function public.save_level_review(jsonb) to authenticated;
commit;
