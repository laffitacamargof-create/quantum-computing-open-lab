-- Connector assignment proposals are staged; MCP never silently changes a user's live routing.
create table if not exists public.nexus_connector_assignment_proposals (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 connector_id uuid not null references public.nexus_user_api_connections(id) on delete cascade,
 module_id text not null check (module_id in ('architect','architect-pro','quantum-app-studio','quantum-puzzle','projects','nexus-connectors')),
 resource_kind text not null check (resource_kind in ('ai','cpu','qpu','storage','external')),
 reason text not null default '' check (char_length(reason) <= 2000),
 status text not null default 'proposed' check (status in ('proposed','approved','rejected','cancelled')),
 proposed_by text not null default 'external_ai' check (char_length(proposed_by) <= 80),
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists nexus_connector_proposals_user_idx on public.nexus_connector_assignment_proposals(user_id,status,created_at desc);
alter table public.nexus_connector_assignment_proposals enable row level security;
drop policy if exists "Users read their own connector assignment proposals" on public.nexus_connector_assignment_proposals;
create policy "Users read their own connector assignment proposals" on public.nexus_connector_assignment_proposals for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users propose their own connector assignments" on public.nexus_connector_assignment_proposals;
create policy "Users propose their own connector assignments" on public.nexus_connector_assignment_proposals for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users review their own connector assignment proposals" on public.nexus_connector_assignment_proposals;
create policy "Users review their own connector assignment proposals" on public.nexus_connector_assignment_proposals for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update on public.nexus_connector_assignment_proposals to authenticated;

create or replace function public.nexus_touch_quantum_app_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;
drop trigger if exists trg_nexus_touch_quantum_app_draft on public.quantum_app_drafts;
create trigger trg_nexus_touch_quantum_app_draft
before update on public.quantum_app_drafts
for each row execute function public.nexus_touch_quantum_app_draft();
