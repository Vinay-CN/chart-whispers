begin;

-- Check the baseline and write under the same row lock. D2 alone would miss
-- remote edits to notes, tags, labels, active status and review timestamps.
create function public.reconcile_level(expected_owner uuid, before_edit jsonb, after_edit jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  prior public.levels := jsonb_populate_record(null::public.levels, before_edit);
  proposed public.levels := jsonb_populate_record(null::public.levels, after_edit);
  target uuid := coalesce(prior.id, proposed.id);
  remote public.levels;
  compared public.levels;
begin
  if owner_id is null or expected_owner is distinct from owner_id then
    raise insufficient_privilege;
  end if;
  if target is null or (before_edit is not null and prior.id is distinct from target)
    or (after_edit is not null and proposed.id is distinct from target) then
    raise exception 'Invalid level edit';
  end if;

  select * into remote from public.levels where user_id = owner_id and id = target for update;
  -- Match the representation returned by fromRow. Creation time belongs to
  -- the server and is unknown for the second edit of a new offline level.
  compared := remote;
  compared.label := coalesce(remote.label, 'Custom');
  compared.tags := coalesce(remote.tags, '{}');
  compared.notes := coalesce(remote.notes, '');
  compared.t1 := date_trunc('milliseconds',remote.t1);
  compared.t2 := date_trunc('milliseconds',remote.t2);
  prior.created_at := remote.created_at;
  proposed.created_at := remote.created_at;

  if remote.id is null and after_edit is null then
    return jsonb_build_object('conflict', false, 'level', null);
  elsif remote.id is not null and compared is not distinct from proposed then
    -- A previous response may have been lost after a successful write.
    return jsonb_build_object('conflict', false, 'level', remote);
  elsif remote.id is null and before_edit is null then
    insert into public.levels(id,user_id,symbol,label,kind,trend_role,price_low,price_high,
      timeframe,source_timeframe,t1,p1,t2,p2,notes,tags,active,last_reviewed_at)
    values(target,owner_id,proposed.symbol,proposed.label,proposed.kind,proposed.trend_role,
      proposed.price_low,proposed.price_high,proposed.timeframe,proposed.source_timeframe,
      proposed.t1,proposed.p1,proposed.t2,proposed.p2,proposed.notes,proposed.tags,
      proposed.active,proposed.last_reviewed_at)
    on conflict (id) do nothing returning * into remote;
    if not found then return jsonb_build_object('conflict',true,'level',null); end if;
  elsif remote.id is null or compared is distinct from prior then
    return jsonb_build_object('conflict',true,'level',case when remote.id is null then null else remote end);
  elsif after_edit is null then
    delete from public.levels where id = target and user_id = owner_id;
    return jsonb_build_object('conflict',false,'level',null);
  else
    update public.levels set symbol = proposed.symbol, label = proposed.label,
      kind = proposed.kind, trend_role = proposed.trend_role, price_low = proposed.price_low,
      price_high = proposed.price_high, timeframe = proposed.timeframe, source_timeframe = proposed.source_timeframe,
      t1 = proposed.t1, p1 = proposed.p1, t2 = proposed.t2, p2 = proposed.p2, notes = proposed.notes,
      tags = proposed.tags, active = proposed.active, last_reviewed_at = proposed.last_reviewed_at
    where id = target and user_id = owner_id returning * into remote;
  end if;
  return jsonb_build_object('conflict',false,'level',remote);
end $$;
revoke all on function public.reconcile_level(uuid,jsonb,jsonb) from public, anon;
grant execute on function public.reconcile_level(uuid,jsonb,jsonb) to authenticated;

commit;
