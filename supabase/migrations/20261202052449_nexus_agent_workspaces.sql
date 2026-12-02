-- Additive private workspace for QuOLab agent-created drafts and collaboration audit.
create table if not exists public.quantum_app_drafts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (char_length(name) between 1 and 160),
 description text not null default '' check (char_length(description) <= 4000),
 python_code text not null default '' check (octet_length(python_code) <= 500000),
 html_code text not null default '' check (octet_length(html_code) <= 500000),
 server_url text not null default '',
 nexus_slot text not null default 'cpu' check (nexus_slot in ('cpu','qpu','storage')),
 nexus_connector_id text not null default '',
 manifest jsonb not null default '{}'::jsonb,
 status text not null default 'draft' check (status in ('draft','ready','archived')),
 version integer not null default 1 check (version > 0),
 created_by_agent text not null default 'user' check (char_length(created_by_agent) <= 80),
 updated_by_agent text not null default 'user' check (char_length(updated_by_agent) <= 80),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists quantum_app_drafts_owner_updated_idx on public.quantum_app_drafts(owner_id, updated_at desc);
alter table public.quantum_app_drafts enable row level security;
drop policy if exists "Users read their own private app drafts" on public.quantum_app_drafts;
create policy "Users read their own private app drafts" on public.quantum_app_drafts for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "Users create their own private app drafts" on public.quantum_app_drafts;
create policy "Users create their own private app drafts" on public.quantum_app_drafts for insert to authenticated with check ((select auth.uid()) = owner_id);
drop policy if exists "Users update their own private app drafts" on public.quantum_app_drafts;
create policy "Users update their own private app drafts" on public.quantum_app_drafts for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
drop policy if exists "Users delete their own private app drafts" on public.quantum_app_drafts;
create policy "Users delete their own private app drafts" on public.quantum_app_drafts for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.quantum_app_drafts to authenticated;

create table if not exists public.nexus_agent_activity (
 id bigint generated always as identity primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 artifact_id uuid references public.quantum_app_drafts(id) on delete set null,
 actor_type text not null check (actor_type in ('user','qnexusai','external_ai','system')),
 actor_id text not null default '' check (char_length(actor_id) <= 120),
 action text not null check (char_length(action) between 1 and 100),
 status text not null default 'completed' check (status in ('started','completed','failed','cancelled')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists nexus_agent_activity_owner_created_idx on public.nexus_agent_activity(owner_id, created_at desc);
create index if not exists nexus_agent_activity_artifact_idx on public.nexus_agent_activity(artifact_id, created_at desc);
alter table public.nexus_agent_activity enable row level security;
drop policy if exists "Users read their own agent activity" on public.nexus_agent_activity;
create policy "Users read their own agent activity" on public.nexus_agent_activity for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "Users append their own agent activity" on public.nexus_agent_activity;
create policy "Users append their own agent activity" on public.nexus_agent_activity for insert to authenticated with check ((select auth.uid()) = owner_id);
grant select, insert on public.nexus_agent_activity to authenticated;
