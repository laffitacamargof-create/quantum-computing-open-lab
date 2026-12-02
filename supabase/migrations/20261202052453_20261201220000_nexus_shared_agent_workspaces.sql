-- Shared, versioned artifacts for collaboration between QNexusAi and external AI clients.
create table if not exists public.nexus_agent_workspaces (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (char_length(name) between 1 and 160),
 description text not null default '' check (char_length(description) <= 4000),
 status text not null default 'active' check (status in ('active','archived')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists nexus_agent_workspaces_owner_idx on public.nexus_agent_workspaces(owner_id,updated_at desc);
alter table public.nexus_agent_workspaces enable row level security;
drop policy if exists "Users manage their own agent workspaces" on public.nexus_agent_workspaces;
create policy "Users manage their own agent workspaces" on public.nexus_agent_workspaces for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
grant select,insert,update,delete on public.nexus_agent_workspaces to authenticated;

create table if not exists public.nexus_agent_artifacts (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.nexus_agent_workspaces(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 artifact_type text not null check (artifact_type in ('quantum_app','quantum_notebook','quantum_circuit','algorithm','project','file','execution_report')),
 module_id text not null check (module_id in ('architect','architect-pro','quantum-app-studio','quantum-puzzle','projects','nexus-connectors','runtime')),
 title text not null check (char_length(title) between 1 and 200),
 payload jsonb not null default '{}'::jsonb,
 storage_path text not null default '',
 status text not null default 'draft' check (status in ('draft','ready','archived')),
 version integer not null default 1 check (version>0),
 created_by_agent text not null default 'user' check (char_length(created_by_agent)<=80),
 updated_by_agent text not null default 'user' check (char_length(updated_by_agent)<=80),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists nexus_agent_artifacts_owner_idx on public.nexus_agent_artifacts(owner_id,updated_at desc);
create index if not exists nexus_agent_artifacts_workspace_idx on public.nexus_agent_artifacts(workspace_id,updated_at desc);
alter table public.nexus_agent_artifacts enable row level security;
drop policy if exists "Users manage their own agent artifacts" on public.nexus_agent_artifacts;
create policy "Users manage their own agent artifacts" on public.nexus_agent_artifacts for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
grant select,insert,update,delete on public.nexus_agent_artifacts to authenticated;

create table if not exists public.nexus_agent_share_proposals (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 artifact_id uuid not null references public.nexus_agent_artifacts(id) on delete cascade,
 grantee_user_id uuid not null references auth.users(id) on delete cascade,
 permissions text[] not null default array['read']::text[] check (permissions <@ array['read','write']::text[]),
 reason text not null default '' check (char_length(reason)<=2000),
 status text not null default 'proposed' check (status in ('proposed','approved','rejected','cancelled')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz
);
create index if not exists nexus_agent_share_proposals_owner_idx on public.nexus_agent_share_proposals(owner_id,status,created_at desc);
alter table public.nexus_agent_share_proposals enable row level security;
drop policy if exists "Users read their own share proposals" on public.nexus_agent_share_proposals;
create policy "Users read their own share proposals" on public.nexus_agent_share_proposals for select to authenticated using ((select auth.uid())=owner_id or (select auth.uid())=grantee_user_id);
drop policy if exists "Artifact owners propose shares" on public.nexus_agent_share_proposals;
create policy "Artifact owners propose shares" on public.nexus_agent_share_proposals for insert to authenticated with check ((select auth.uid())=owner_id and exists(select 1 from public.nexus_agent_artifacts a where a.id=artifact_id and a.owner_id=(select auth.uid())));
drop policy if exists "Users respond to share proposals" on public.nexus_agent_share_proposals;
create policy "Users respond to share proposals" on public.nexus_agent_share_proposals for update to authenticated using ((select auth.uid())=grantee_user_id or (select auth.uid())=owner_id) with check ((select auth.uid())=grantee_user_id or (select auth.uid())=owner_id);
grant select,insert,update on public.nexus_agent_share_proposals to authenticated;

create or replace function public.nexus_touch_agent_artifact()
returns trigger language plpgsql set search_path='' as $$
begin new.updated_at:=now();new.version:=old.version+1;return new;end;$$;
drop trigger if exists trg_nexus_touch_agent_artifact on public.nexus_agent_artifacts;
create trigger trg_nexus_touch_agent_artifact before update on public.nexus_agent_artifacts for each row execute function public.nexus_touch_agent_artifact();

create table if not exists public.nexus_agent_artifact_shares (
 id uuid primary key default gen_random_uuid(),
 artifact_id uuid not null references public.nexus_agent_artifacts(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 grantee_user_id uuid not null references auth.users(id) on delete cascade,
 permissions text[] not null default array['read']::text[],
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 unique(artifact_id,grantee_user_id)
);
alter table public.nexus_agent_artifact_shares enable row level security;
drop policy if exists "Users read their artifact shares" on public.nexus_agent_artifact_shares;
create policy "Users read their artifact shares" on public.nexus_agent_artifact_shares for select to authenticated using ((select auth.uid())=owner_id or (select auth.uid())=grantee_user_id);
drop policy if exists "Artifact owners create shares" on public.nexus_agent_artifact_shares;
create policy "Artifact owners create shares" on public.nexus_agent_artifact_shares for insert to authenticated with check ((select auth.uid())=owner_id);
drop policy if exists "Artifact owners revoke shares" on public.nexus_agent_artifact_shares;
create policy "Artifact owners revoke shares" on public.nexus_agent_artifact_shares for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
grant select,insert,update on public.nexus_agent_artifact_shares to authenticated;

drop policy if exists "Users manage their own agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners and shared users read agent artifacts" on public.nexus_agent_artifacts for select to authenticated
using ((select auth.uid())=owner_id or exists(
 select 1 from public.nexus_agent_artifact_shares s where s.artifact_id=id and s.grantee_user_id=(select auth.uid()) and s.revoked_at is null and 'read'=any(s.permissions)
));
create policy "Owners and shared users update agent artifacts" on public.nexus_agent_artifacts for update to authenticated
using ((select auth.uid())=owner_id or exists(
 select 1 from public.nexus_agent_artifact_shares s where s.artifact_id=id and s.grantee_user_id=(select auth.uid()) and s.revoked_at is null and 'write'=any(s.permissions)
))
with check ((select auth.uid())=owner_id or exists(
 select 1 from public.nexus_agent_artifact_shares s where s.artifact_id=id and s.grantee_user_id=(select auth.uid()) and s.revoked_at is null and 'write'=any(s.permissions)
));

create or replace function public.nexus_approve_agent_share(p_proposal_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare proposal public.nexus_agent_share_proposals%rowtype; share_id uuid;
begin
 select * into proposal from public.nexus_agent_share_proposals where id=p_proposal_id for update;
 if not found or proposal.grantee_user_id <> (select auth.uid()) then raise exception 'share_proposal_not_owned'; end if;
 if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
 insert into public.nexus_agent_artifact_shares(artifact_id,owner_id,grantee_user_id,permissions)
 values(proposal.artifact_id,proposal.owner_id,proposal.grantee_user_id,proposal.permissions)
 on conflict(artifact_id,grantee_user_id) do update set permissions=excluded.permissions,revoked_at=null
 returning id into share_id;
 update public.nexus_agent_share_proposals set status='approved',reviewed_at=now() where id=p_proposal_id;
 return share_id;
end;
$$;
revoke all on function public.nexus_approve_agent_share(uuid) from public, anon;
grant execute on function public.nexus_approve_agent_share(uuid) to authenticated;

drop policy if exists "Owners create agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners create agent artifacts" on public.nexus_agent_artifacts for insert to authenticated with check ((select auth.uid())=owner_id and exists(select 1 from public.nexus_agent_workspaces w where w.id=workspace_id and w.owner_id=(select auth.uid())));
drop policy if exists "Owners delete agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners delete agent artifacts" on public.nexus_agent_artifacts for delete to authenticated using ((select auth.uid())=owner_id);

drop policy if exists "Users respond to share proposals" on public.nexus_agent_share_proposals;
drop policy if exists "Owners manage their share proposals" on public.nexus_agent_share_proposals;
create policy "Owners manage their share proposals" on public.nexus_agent_share_proposals for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);

-- Only the recipient approval RPC can create an effective share. No direct INSERT path.
drop policy if exists "Artifact owners create shares" on public.nexus_agent_artifact_shares;
revoke insert on public.nexus_agent_artifact_shares from authenticated;
grant select,update on public.nexus_agent_artifact_shares to authenticated;

-- Share proposal state transitions are controlled by narrow SECURITY DEFINER RPCs.
drop policy if exists "Owners manage their share proposals" on public.nexus_agent_share_proposals;
revoke update on public.nexus_agent_share_proposals from authenticated;
grant select,insert on public.nexus_agent_share_proposals to authenticated;

create or replace function public.nexus_reject_agent_share(p_proposal_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare proposal public.nexus_agent_share_proposals%rowtype;
begin
 select * into proposal from public.nexus_agent_share_proposals where id=p_proposal_id for update;
 if not found or proposal.grantee_user_id <> (select auth.uid()) then raise exception 'share_proposal_not_owned'; end if;
 if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
 update public.nexus_agent_share_proposals set status='rejected',reviewed_at=now() where id=p_proposal_id;
 return true;
end;
$$;
revoke all on function public.nexus_reject_agent_share(uuid) from public,anon;
grant execute on function public.nexus_reject_agent_share(uuid) to authenticated;

create or replace function public.nexus_cancel_agent_share(p_proposal_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare proposal public.nexus_agent_share_proposals%rowtype;
begin
 select * into proposal from public.nexus_agent_share_proposals where id=p_proposal_id for update;
 if not found or proposal.owner_id <> (select auth.uid()) then raise exception 'share_proposal_not_owned'; end if;
 if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
 update public.nexus_agent_share_proposals set status='cancelled',reviewed_at=now() where id=p_proposal_id;
 return true;
end;
$$;
revoke all on function public.nexus_cancel_agent_share(uuid) from public,anon;
grant execute on function public.nexus_cancel_agent_share(uuid) to authenticated;
