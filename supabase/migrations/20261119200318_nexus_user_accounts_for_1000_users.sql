
create table if not exists public.nexus_user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  locale text not null default 'es' check (locale in ('es','en','fr','pt','de','other')),
  role text not null default 'user' check (role in ('user','admin')),
  account_status text not null default 'active' check (account_status in ('active','suspended')),
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nexus_user_api_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  service_kind text not null check (service_kind in ('ai','cpu','qpu','storage','external')),
  provider text not null,
  endpoint_url text not null,
  model text not null default '',
  auth_type text not null default 'none' check (auth_type in ('none','bearer','api_key','basic','oauth')),
  secret_ref text,
  display_name text not null default '',
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nexus_api_endpoint_https check (endpoint_url ~ '^https://')
);

create table if not exists public.nexus_user_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  url text not null,
  link_type text not null default 'resource' check (link_type in ('resource','documentation','api','project','other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nexus_user_link_https check (url ~ '^https://')
);

create index if not exists nexus_api_user_kind_idx on public.nexus_user_api_connections(user_id, service_kind);
create index if not exists nexus_links_user_idx on public.nexus_user_links(user_id);
create index if not exists nexus_profiles_status_idx on public.nexus_user_profiles(account_status);

alter table public.nexus_user_profiles enable row level security;
alter table public.nexus_user_api_connections enable row level security;
alter table public.nexus_user_links enable row level security;

drop policy if exists "Users read own Nexus profile" on public.nexus_user_profiles;
create policy "Users read own Nexus profile" on public.nexus_user_profiles
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users update own Nexus profile" on public.nexus_user_profiles;
create policy "Users update own Nexus profile" on public.nexus_user_profiles
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users read own API connections" on public.nexus_user_api_connections;
create policy "Users read own API connections" on public.nexus_user_api_connections
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users create own API connections" on public.nexus_user_api_connections;
create policy "Users create own API connections" on public.nexus_user_api_connections
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own API connections" on public.nexus_user_api_connections;
create policy "Users update own API connections" on public.nexus_user_api_connections
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own API connections" on public.nexus_user_api_connections;
create policy "Users delete own API connections" on public.nexus_user_api_connections
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own links" on public.nexus_user_links;
create policy "Users read own links" on public.nexus_user_links
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users create own links" on public.nexus_user_links;
create policy "Users create own links" on public.nexus_user_links
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own links" on public.nexus_user_links;
create policy "Users update own links" on public.nexus_user_links
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own links" on public.nexus_user_links;
create policy "Users delete own links" on public.nexus_user_links
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.nexus_user_profiles from anon;
revoke all on public.nexus_user_api_connections from anon;
revoke all on public.nexus_user_links from anon;
grant select on public.nexus_user_profiles to authenticated;
grant update (display_name, locale, preferences, updated_at) on public.nexus_user_profiles to authenticated;
grant select, insert, delete on public.nexus_user_api_connections to authenticated;
grant update (service_kind, provider, endpoint_url, model, auth_type, display_name, enabled, config, updated_at) on public.nexus_user_api_connections to authenticated;
grant select, insert, update, delete on public.nexus_user_links to authenticated;

create or replace function public.nexus_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.nexus_user_profiles (user_id, display_name, locale)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'locale', 'es')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.nexus_handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_nexus_profile on auth.users;
create trigger on_auth_user_created_nexus_profile
  after insert on auth.users
  for each row execute function public.nexus_handle_new_user();

insert into public.nexus_user_profiles (user_id, display_name)
select id, coalesce(raw_user_meta_data ->> 'name', raw_user_meta_data ->> 'full_name', '')
from auth.users
on conflict (user_id) do nothing;
