-- A single consistent snapshot avoids PostgREST's row cap on long event histories.
-- The caller's RLS policies apply. Exclude subscription secrets and worker state.
create function public.export_my_workspace() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'levels', (select coalesce(jsonb_agg(t), '[]') from public.levels t where user_id = auth.uid()),
    'user_settings', (select coalesce(jsonb_agg(t), '[]') from public.user_settings t where user_id = auth.uid()),
    'boards', (select coalesce(jsonb_agg(t), '[]') from public.boards t where user_id = auth.uid()),
    'alert_events', (select coalesce(jsonb_agg(t), '[]') from public.alert_events t where user_id = auth.uid()),
    'level_outcomes', (select coalesce(jsonb_agg(t), '[]') from public.level_outcomes t where user_id = auth.uid()),
    'journal_entries', (select coalesce(jsonb_agg(t), '[]') from public.journal_entries t where user_id = auth.uid()),
    'level_templates', (select coalesce(jsonb_agg(t), '[]') from public.level_templates t where user_id = auth.uid()),
    'backtest_runs', (select coalesce(jsonb_agg(t), '[]') from public.backtest_runs t where user_id = auth.uid()),
    'level_alert_settings', (select coalesce(jsonb_agg(t), '[]') from public.level_alert_settings t where user_id = auth.uid()),
    'reference_levels', (select coalesce(jsonb_agg(t), '[]') from public.reference_levels t where user_id = auth.uid()),
    'oi_snapshots', (select coalesce(jsonb_agg(t), '[]') from public.oi_snapshots t where user_id = auth.uid())
  )
$$;

-- expected_user guards against an account switch between confirmation and submit.
-- Only the verified caller is a deletion target. All children cascade atomically.
create function public.delete_my_account(confirmation text, expected_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or caller is distinct from expected_user or confirmation is distinct from 'DELETE' then
    raise insufficient_privilege using message = 'Account confirmation required';
  end if;
  delete from auth.users where id = caller;
  if not found then raise exception 'Account unavailable'; end if;
end;
$$;
revoke all on function public.export_my_workspace(), public.delete_my_account(text, uuid) from public, anon;
grant execute on function public.export_my_workspace(), public.delete_my_account(text, uuid) to authenticated;
