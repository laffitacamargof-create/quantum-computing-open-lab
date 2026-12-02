-- Require an active, non-anonymous Supabase profile for connector metadata and credential writes.
create or replace function connector_private.require_active_connector_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or auth.uid() <> new.user_id
     or coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;

  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = new.user_id
      and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;

  return new;
end;
$$;

revoke all on function connector_private.require_active_connector_owner() from public, anon, authenticated, service_role;
drop trigger if exists nexus_connector_active_owner_guard on public.nexus_user_api_connections;
create trigger nexus_connector_active_owner_guard
before insert or update on public.nexus_user_api_connections
for each row execute function connector_private.require_active_connector_owner();

drop policy if exists "Users create own API connections" on public.nexus_user_api_connections;
create policy "Users create own API connections"
on public.nexus_user_api_connections for insert to authenticated
with check (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
  and exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = (select auth.uid()) and p.account_status = 'active'
  )
);

drop policy if exists "Users read own API connections" on public.nexus_user_api_connections;
create policy "Users read own API connections"
on public.nexus_user_api_connections for select to authenticated
using (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
  and exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = (select auth.uid()) and p.account_status = 'active'
  )
);

drop policy if exists "Users update own API connections" on public.nexus_user_api_connections;
create policy "Users update own API connections"
on public.nexus_user_api_connections for update to authenticated
using (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
  and exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = (select auth.uid()) and p.account_status = 'active'
  )
)
with check (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
  and exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = (select auth.uid()) and p.account_status = 'active'
  )
);

drop policy if exists "Users delete own API connections" on public.nexus_user_api_connections;
create policy "Users delete own API connections"
on public.nexus_user_api_connections for delete to authenticated
using (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
  and exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = (select auth.uid()) and p.account_status = 'active'
  )
);
