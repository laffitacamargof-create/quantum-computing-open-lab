create table if not exists public.nexus_oauth_client_permissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (length(btrim(client_id)) between 1 and 128),
  client_name text not null default 'External AI' check (length(client_name) <= 160),
  redirect_uri text not null default '' check (length(redirect_uri) <= 500),
  permissions text[] not null default array['read']::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint nexus_oauth_client_permissions_unique unique(owner_id, client_id),
  constraint nexus_oauth_client_permissions_allowed check (
    cardinality(permissions) between 1 and 6
    and permissions <@ array['read','write','execute','connectors','share','operator']::text[]
    and 'read' = any(permissions)
  )
);

create index if not exists nexus_oauth_client_permissions_owner_id_idx
  on public.nexus_oauth_client_permissions(owner_id);
create index if not exists nexus_oauth_client_permissions_client_id_idx
  on public.nexus_oauth_client_permissions(client_id);

alter table public.nexus_oauth_client_permissions enable row level security;
revoke all on table public.nexus_oauth_client_permissions from public, anon, authenticated;
grant select on table public.nexus_oauth_client_permissions to authenticated;
grant all on table public.nexus_oauth_client_permissions to service_role;

drop policy if exists "Users read their OAuth client permissions" on public.nexus_oauth_client_permissions;
create policy "Users read their OAuth client permissions"
on public.nexus_oauth_client_permissions
for select to authenticated
using (
  owner_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false
);

create or replace function connector_private.nexus_set_oauth_client_permissions(
  p_client_id text,
  p_client_name text,
  p_redirect_uri text,
  p_permissions text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_client_id text := nullif(btrim(p_client_id), '');
  v_permissions text[];
  v_row public.nexus_oauth_client_permissions%rowtype;
  v_allowed text[] := array['read','write','execute','connectors','share','operator']::text[];
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if nullif(auth.jwt()->>'client_id','') is not null then
    raise exception 'first_party_session_required';
  end if;
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = v_uid and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;
  if v_client_id is null or length(v_client_id) > 128 then
    raise exception 'invalid_oauth_client_id';
  end if;
  if p_permissions is null or cardinality(p_permissions) < 1 or cardinality(p_permissions) > 6
     or not (p_permissions <@ v_allowed)
     or not ('read' = any(p_permissions)) then
    raise exception 'invalid_oauth_client_permissions';
  end if;

  select array_agg(distinct permission order by permission)
    into v_permissions
    from unnest(p_permissions) as permission;

  insert into public.nexus_oauth_client_permissions
    (owner_id, client_id, client_name, redirect_uri, permissions, revoked_at, updated_at)
  values (
    v_uid,
    v_client_id,
    left(coalesce(nullif(btrim(p_client_name), ''), 'External AI'), 160),
    left(coalesce(p_redirect_uri, ''), 500),
    v_permissions,
    null,
    now()
  )
  on conflict (owner_id, client_id)
  do update set
    client_name = excluded.client_name,
    redirect_uri = excluded.redirect_uri,
    permissions = excluded.permissions,
    revoked_at = null,
    updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'client_id', v_row.client_id,
    'client_name', v_row.client_name,
    'permissions', v_row.permissions,
    'revoked_at', v_row.revoked_at
  );
end;
$$;

create or replace function connector_private.nexus_revoke_oauth_client_permissions(p_client_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_client_id text := nullif(btrim(p_client_id), '');
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if nullif(auth.jwt()->>'client_id','') is not null then
    raise exception 'first_party_session_required';
  end if;
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = v_uid and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;
  if v_client_id is null or length(v_client_id) > 128 then
    raise exception 'invalid_oauth_client_id';
  end if;

  update public.nexus_oauth_client_permissions
     set revoked_at = now(), updated_at = now()
   where owner_id = v_uid and client_id = v_client_id and revoked_at is null;
  if not found then
    raise exception 'oauth_client_permission_not_found';
  end if;
  return true;
end;
$$;

grant usage on schema connector_private to authenticated;
revoke all on function connector_private.nexus_set_oauth_client_permissions(text,text,text,text[]) from public, anon, service_role;
grant execute on function connector_private.nexus_set_oauth_client_permissions(text,text,text,text[]) to authenticated;
revoke all on function connector_private.nexus_revoke_oauth_client_permissions(text) from public, anon, service_role;
grant execute on function connector_private.nexus_revoke_oauth_client_permissions(text) to authenticated;

create or replace function public.nexus_current_oauth_client_id()
returns text
language sql
security invoker
set search_path = ''
as $$
  select nullif(auth.jwt()->>'client_id', '');
$$;
revoke all on function public.nexus_current_oauth_client_id() from public, anon, service_role;
grant execute on function public.nexus_current_oauth_client_id() to authenticated;

create or replace function public.nexus_set_oauth_client_permissions(
  p_client_id text,
  p_client_name text,
  p_redirect_uri text,
  p_permissions text[]
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_set_oauth_client_permissions(
    p_client_id, p_client_name, p_redirect_uri, p_permissions
  );
$$;
revoke all on function public.nexus_set_oauth_client_permissions(text,text,text,text[]) from public, anon, service_role;
grant execute on function public.nexus_set_oauth_client_permissions(text,text,text,text[]) to authenticated;

create or replace function public.nexus_revoke_oauth_client_permissions(p_client_id text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_revoke_oauth_client_permissions(p_client_id);
$$;
revoke all on function public.nexus_revoke_oauth_client_permissions(text) from public, anon, service_role;
grant execute on function public.nexus_revoke_oauth_client_permissions(text) to authenticated;
