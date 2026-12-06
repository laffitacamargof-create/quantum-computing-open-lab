create table if not exists public.nexus_founder_connector_routes (
  resource_kind text primary key check (resource_kind in ('cpu','qpu','storage')),
  connector_id uuid null references public.nexus_user_api_connections(id) on delete set null,
  revision bigint not null default 1 check (revision > 0),
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.nexus_founder_connector_routes enable row level security;
drop policy if exists "Registered users read founder connector routes" on public.nexus_founder_connector_routes;
create policy "Registered users read founder connector routes"
on public.nexus_founder_connector_routes for select to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean,false) = false);
revoke all on public.nexus_founder_connector_routes from anon;
grant select on public.nexus_founder_connector_routes to authenticated;
revoke insert, update, delete on public.nexus_founder_connector_routes from anon, authenticated;

create or replace function public.nexus_set_founder_connector_route(
  p_resource_kind text,
  p_connector_id uuid,
  p_expected_revision bigint default 0
) returns public.nexus_founder_connector_routes
language plpgsql
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.nexus_founder_connector_routes;
  v_expected_service text;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then
    raise exception 'registered_user_required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id=v_uid and p.role='admin' and p.account_status='active'
  ) then
    raise exception 'founder_admin_required' using errcode='42501';
  end if;
  if p_resource_kind not in ('cpu','qpu','storage') then
    raise exception 'unsupported_founder_slot' using errcode='22023';
  end if;
  v_expected_service := p_resource_kind;
  if p_connector_id is not null and not exists (
    select 1 from public.nexus_user_api_connections c
    where c.id=p_connector_id and c.user_id=v_uid
      and c.service_kind=v_expected_service and c.enabled=true
  ) then
    raise exception 'founder_connector_missing_or_incompatible' using errcode='22023';
  end if;
  insert into public.nexus_founder_connector_routes(resource_kind,connector_id,revision,updated_by,updated_at)
  values(p_resource_kind,null,1,v_uid,now())
  on conflict(resource_kind) do nothing;
  select * into v_row from public.nexus_founder_connector_routes
  where resource_kind=p_resource_kind for update;
  if v_row.revision <> coalesce(p_expected_revision,0) then
    raise exception 'Founder route changed in another session; reload before saving.'
      using errcode='40001',
      detail='expected_revision='||coalesce(p_expected_revision,0)||', current_revision='||v_row.revision;
  end if;
  update public.nexus_founder_connector_routes
  set connector_id=p_connector_id, revision=v_row.revision+1, updated_by=v_uid, updated_at=now()
  where resource_kind=p_resource_kind returning * into v_row;
  return v_row;
end
$function$;
revoke all on function public.nexus_set_founder_connector_route(text,uuid,bigint) from public, anon;
grant execute on function public.nexus_set_founder_connector_route(text,uuid,bigint) to authenticated;

create table if not exists public.nexus_ai_provider_routes (
  owner_id uuid not null references auth.users(id) on delete cascade,
  connector_id uuid not null references public.nexus_user_api_connections(id) on delete cascade,
  priority integer not null check (priority between 1 and 1000),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key(owner_id,connector_id),
  unique(owner_id,priority)
);
alter table public.nexus_ai_provider_routes enable row level security;
drop policy if exists "Users read own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users read own AI provider routes" on public.nexus_ai_provider_routes
for select to authenticated using (owner_id=(select auth.uid()));
drop policy if exists "Users insert own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users insert own AI provider routes" on public.nexus_ai_provider_routes
for insert to authenticated with check (
  owner_id=(select auth.uid()) and exists (
    select 1 from public.nexus_user_api_connections c
    where c.id=connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai'
  )
);
drop policy if exists "Users update own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users update own AI provider routes" on public.nexus_ai_provider_routes
for update to authenticated using (owner_id=(select auth.uid()))
with check (
  owner_id=(select auth.uid()) and exists (
    select 1 from public.nexus_user_api_connections c
    where c.id=connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai'
  )
);
drop policy if exists "Users delete own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users delete own AI provider routes" on public.nexus_ai_provider_routes
for delete to authenticated using (owner_id=(select auth.uid()));
revoke all on public.nexus_ai_provider_routes from anon;
grant select,insert,update,delete on public.nexus_ai_provider_routes to authenticated;
create index if not exists nexus_ai_provider_routes_order_idx
on public.nexus_ai_provider_routes(owner_id,priority) where enabled=true;
