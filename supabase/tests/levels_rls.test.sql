begin;

insert into auth.users (id, email) values
  ('6ea110bf-0100-4800-8000-000000000001', 'rls-check-a@example.invalid'),
  ('6ea110bf-0100-4800-8000-000000000002', 'rls-check-b@example.invalid');
insert into public.levels (user_id, symbol, kind, label, price_low, price_high) values
  ('6ea110bf-0100-4800-8000-000000000001', 'RELIANCE', 'support', 'RLS fixture A', 100, 100),
  ('6ea110bf-0100-4800-8000-000000000002', 'RELIANCE', 'support', 'RLS fixture B', 200, 200);
insert into public.boards (user_id, name) values
  ('6ea110bf-0100-4800-8000-000000000001', 'RLS fixture A'),
  ('6ea110bf-0100-4800-8000-000000000002', 'RLS fixture B');
insert into public.user_settings (user_id, distance_mode) values
  ('6ea110bf-0100-4800-8000-000000000001', 'atr'),
  ('6ea110bf-0100-4800-8000-000000000002', 'percent');

select '1..3';
set local role authenticated;
set local request.jwt.claim.sub = '6ea110bf-0100-4800-8000-000000000001';
do $$
begin
  if (select array_agg(label) from public.levels) is distinct from array['RLS fixture A'] then
    raise exception 'User A cannot read exactly their own level';
  end if;
  if (select array_agg(name) from public.boards) is distinct from array['RLS fixture A']
     or (select array_agg(distance_mode) from public.user_settings) is distinct from array['atr'] then
    raise exception 'Boards or settings are not isolated';
  end if;
end;
$$;
select 'ok 1 - User A sees only their own levels, boards and settings';

do $$
begin
  update public.levels set notes = 'should never write' where label = 'RLS fixture B';
  if found then raise exception 'User A updated a level belonging to User B'; end if;
  begin
    insert into public.levels (user_id, symbol, kind, price_low, price_high)
      values ('6ea110bf-0100-4800-8000-000000000002', 'RELIANCE', 'support', 1, 1);
    raise exception 'User A inserted a level owned by User B';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
select 'ok 2 - User A cannot write to User B levels';

set local request.jwt.claim.sub = '6ea110bf-0100-4800-8000-000000000002';
do $$
begin
  if (select array_agg(label) from public.levels) is distinct from array['RLS fixture B'] then
    raise exception 'User B cannot read exactly their own level';
  end if;
end;
$$;
select 'ok 3 - User B sees only their own levels';
rollback;
