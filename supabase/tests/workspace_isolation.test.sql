begin;
insert into auth.users(id,email) values
  ('00000000-1000-4000-8000-000000000001','account-one@example.invalid'),
  ('00000000-1000-4000-8000-000000000002','account-two@example.invalid');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-1000-4000-8000-000000000001';
insert into public.levels(id,user_id,symbol,kind,price_low,price_high)
  values(auth.uid(),auth.uid(),'RELIANCE','support',100,100);
insert into public.alert_events(level_id,user_id,kind,price)
  values(auth.uid(),auth.uid(),'touched',100);
insert into public.level_outcomes(level_id,user_id,result)
  values(auth.uid(),auth.uid(),'respected');
insert into public.boards(user_id,name) values(auth.uid(),'Opening levels');
insert into public.user_settings(user_id,distance_mode) values(auth.uid(),'atr');
select '1..3';
do $$
declare tbl text; hits integer;
begin
  foreach tbl in array array['levels','alert_events','level_outcomes','boards','user_settings'] loop
    execute format('select count(*) from public.%I', tbl) into hits;
    if hits <> 1 then raise exception 'Owner could not read %', tbl; end if;
    execute format('update public.%I set user_id = auth.uid()', tbl);
    get diagnostics hits = row_count;
    if hits <> 1 then raise exception 'Owner could not update %', tbl; end if;
  end loop;
end $$;
select 'ok 1 - The owner can create, read and update all five workspace records';
set local request.jwt.claim.sub = '00000000-1000-4000-8000-000000000002';
do $$
declare tbl text; hits integer;
begin
  foreach tbl in array array['levels','alert_events','level_outcomes','boards','user_settings'] loop
    execute format('select count(*) from public.%I', tbl) into hits;
    if hits <> 0 then raise exception 'Another account could read %', tbl; end if;
    execute format('delete from public.%I', tbl);
    get diagnostics hits = row_count;
    if hits <> 0 then raise exception 'Another account could delete %', tbl; end if;
  end loop;
end $$;
select 'ok 2 - A second account cannot read or remove those five records';
do $$
declare other uuid := '00000000-1000-4000-8000-000000000001';
begin
  begin
    insert into public.alert_events(level_id,user_id,kind,price) values(other,auth.uid(),'touched',100);
    raise exception 'Foreign level accepted an event';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.level_outcomes(level_id,user_id,result) values(other,auth.uid(),'broken');
    raise exception 'Foreign level accepted an outcome';
  exception when foreign_key_violation then null; end;
  begin
    perform 1 from public.level_state;
    raise exception 'Browser read a worker checkpoint';
  exception when insufficient_privilege then null; end;
end $$;
select 'ok 3 - Foreign event and outcome parents are rejected and worker state is private';
rollback;
