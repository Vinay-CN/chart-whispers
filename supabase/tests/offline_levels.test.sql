begin;
insert into auth.users (id,email) values
  ('6ea110bf-0100-4800-8000-000000000001','offline-a@example.invalid'),
  ('6ea110bf-0100-4800-8000-000000000002','offline-b@example.invalid');
set local role authenticated;
set local request.jwt.claim.sub = '6ea110bf-0100-4800-8000-000000000001';
select '1..4';
do $$
declare
  owner_id uuid := auth.uid();
  draft jsonb := jsonb_build_object('id',gen_random_uuid(),'symbol','RELIANCE','kind','support',
    'price_low',100,'price_high',100,'active',true,'label','S1','timeframe','1D',
    'notes','','tags','[]'::jsonb,'user_id',owner_id,'revision',1);
  original jsonb;
  changed jsonb;
  retry jsonb;
begin
  original := public.reconcile_level(owner_id,null,draft)->'level';
  retry := public.reconcile_level(owner_id,null,draft);
  if original->>'revision' is distinct from '1' or retry->'level' is distinct from original or
    retry->>'conflict' is distinct from 'false' then raise exception 'Create retry failed'; end if;
  changed := public.reconcile_level(owner_id,original,draft || '{"price_high":102,"revision":2}') -> 'level';
  if changed->>'revision' is distinct from '2' or public.reconcile_level(owner_id,original,null)->>'conflict'
    is distinct from 'true' then raise exception 'Stale delete allowed'; end if;
  update public.levels set notes = 'Edited on phone' where id = (changed->>'id')::uuid;
  if public.reconcile_level(owner_id,changed,draft)->>'conflict' is distinct from 'true' then
    raise exception 'Concurrent note lost'; end if;
  select to_jsonb(l) into changed from public.levels l where id = (changed->>'id')::uuid;
  if public.reconcile_level(owner_id,changed,null)->>'conflict' is distinct from 'false' or
     public.reconcile_level(owner_id,changed,null)->>'conflict' is distinct from 'false' or
     public.reconcile_level(owner_id,changed,draft)->>'conflict' is distinct from 'true' then
    raise exception 'Delete retry or stale update failed'; end if;
  begin
    perform public.reconcile_level('6ea110bf-0100-4800-8000-000000000002', null, draft);
    raise exception 'Cross-owner replay was accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
select 'ok 1 - Insert retries are idempotent';
select 'ok 2 - Revision changes and cosmetic edits prevent stale writes and deletes';
select 'ok 3 - Delete retries are idempotent and deleted rows stay deleted';
select 'ok 4 - A different authenticated owner cannot replay a queue';
rollback;
