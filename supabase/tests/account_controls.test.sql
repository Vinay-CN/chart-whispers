begin;
insert into auth.users (id, email) values
 ('11111111-0000-4000-8000-000000000001', 'workspace-a@example.invalid'),
 ('11111111-0000-4000-8000-000000000002', 'workspace-b@example.invalid');
insert into public.levels (id,user_id,symbol,kind,label,price_low,price_high)
  select id,id,'RELIANCE','support','S1',100,100 from auth.users
  where id in ('11111111-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000002');
insert into public.level_outcomes (level_id,user_id,result)
  select id,id,'respected' from public.levels where id = user_id and id in
  ('11111111-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000002');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret) values
  ('11111111-0000-4000-8000-000000000001','https://example.invalid','fixture','fixture');
select '1..3';
set local role authenticated;
set local request.jwt.claim.sub = '11111111-0000-4000-8000-000000000001';
do $$
declare
  snapshot jsonb := public.export_my_workspace();
begin
  if jsonb_array_length(snapshot->'levels') <> 1 or jsonb_array_length(snapshot->'level_outcomes') <> 1
     or snapshot::text like '%11111111-0000-4000-8000-000000000002%' or snapshot::text like '%fixture%'
     or not snapshot ?& array['levels','boards','alert_events','level_outcomes','journal_entries','level_templates','backtest_runs','user_settings']
  then raise exception 'Unexpected export'; end if;
end;
$$;
select 'ok 1 - Account export isolates the signed-in user and excludes subscription credentials';
do $$
begin
  begin
    perform public.delete_my_account('DELETE', '11111111-0000-4000-8000-000000000002');
    raise exception 'Accepted a different account';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_my_account(null, auth.uid());
    raise exception 'Accepted a missing confirmation';
  exception when insufficient_privilege then null; end;
end;
$$;
select 'ok 2 - Deletion requires a matching caller and explicit confirmation';
select public.delete_my_account('DELETE', auth.uid());
reset role;
do $$
declare
  a uuid := '11111111-0000-4000-8000-000000000001';
  b uuid := '11111111-0000-4000-8000-000000000002';
begin
  if exists(select from auth.users where id = a) or exists(select from public.levels where user_id = a)
     or exists(select from public.push_subscriptions where user_id = a)
     or exists(select from public.level_state where level_id = a) or exists(select from public.level_outcomes where user_id = a)
     or not exists(select from public.level_state where level_id = b)
     or not exists(select from public.level_outcomes where user_id = b)
     or has_function_privilege('anon','public.delete_my_account(text,uuid)','execute')
  then raise exception 'Unexpected account deletion scope'; end if;
end;
$$;
select 'ok 3 - Cascades include device subscriptions and checkpoints, preserving the second user';
rollback;
