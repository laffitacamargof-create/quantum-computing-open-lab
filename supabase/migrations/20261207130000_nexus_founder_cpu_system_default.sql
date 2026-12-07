alter table public.nexus_founder_connector_routes
  add column if not exists endpoint_url text,
  add column if not exists auth_type text not null default 'none',
  add column if not exists display_name text,
  add column if not exists config jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.nexus_founder_connector_routes'::regclass
      and conname = 'nexus_founder_connector_routes_system_endpoint_https'
  ) then
    alter table public.nexus_founder_connector_routes
      add constraint nexus_founder_connector_routes_system_endpoint_https
      check (endpoint_url is null or endpoint_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/.*)?$');
  end if;
end
$$;

insert into public.nexus_founder_connector_routes
  (resource_kind, connector_id, revision, updated_by, updated_at,
   endpoint_url, auth_type, display_name, config)
values
  ('cpu', null, 1, null, now(),
   'https://francilaffita1027-qcol-motor.hf.space',
   'none',
   'QCOL Motor · Founder CPU',
   jsonb_build_object('via', 'server_proxy', 'method', 'POST', 'timeout', 30000))
on conflict (resource_kind) do update
set endpoint_url = coalesce(public.nexus_founder_connector_routes.endpoint_url, excluded.endpoint_url),
    auth_type = coalesce(public.nexus_founder_connector_routes.auth_type, 'none'),
    display_name = coalesce(public.nexus_founder_connector_routes.display_name, excluded.display_name),
    config = case
      when public.nexus_founder_connector_routes.config = '{}'::jsonb then excluded.config
      else public.nexus_founder_connector_routes.config
    end,
    updated_at = case
      when public.nexus_founder_connector_routes.endpoint_url is null
       and public.nexus_founder_connector_routes.connector_id is null then now()
      else public.nexus_founder_connector_routes.updated_at
    end
where public.nexus_founder_connector_routes.connector_id is null
  and public.nexus_founder_connector_routes.endpoint_url is null;
