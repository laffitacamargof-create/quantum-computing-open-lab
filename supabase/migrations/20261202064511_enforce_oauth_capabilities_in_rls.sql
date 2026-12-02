-- Reconciled copy of the QCOL2 migration already recorded as
-- 20261202064511 / enforce_oauth_capabilities_in_rls.
-- The SQL below was reconstructed from the active database function and
-- pg_policies definitions so repository history matches the deployed schema.
-- Do not apply this as a new migration to QCOL2; its version is already recorded.

create or replace function public.nexus_oauth_client_has_permission(p_permission text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and p_permission = any(array['read','write','execute','connectors','share','operator']::text[])
    and coalesce((((select auth.jwt())->>'is_anonymous')::boolean), false) = false
    and exists (
      select 1 from public.nexus_user_profiles p
      where p.user_id = (select auth.uid()) and p.account_status = 'active'
    )
    and (
      nullif((select auth.jwt())->>'client_id', '') is null
      or exists (
        select 1 from public.nexus_oauth_client_permissions c
        where c.owner_id = (select auth.uid())
          and c.client_id = nullif((select auth.jwt())->>'client_id', '')
          and c.revoked_at is null
          and p_permission = any(c.permissions)
      )
    );
$$;
revoke all on function public.nexus_oauth_client_has_permission(text) from public, anon;
grant execute on function public.nexus_oauth_client_has_permission(text) to authenticated;

alter table public.nexus_agent_activity enable row level security;
alter table public.nexus_agent_artifact_shares enable row level security;
alter table public.nexus_agent_artifacts enable row level security;
alter table public.nexus_agent_share_proposals enable row level security;
alter table public.nexus_agent_workspaces enable row level security;
alter table public.nexus_connector_assignment_proposals enable row level security;
alter table public.nexus_user_api_connections enable row level security;
alter table public.quantum_app_drafts enable row level security;

drop policy if exists "Users append their own agent activity" on public.nexus_agent_activity;
create policy "Users append their own agent activity"
on public.nexus_agent_activity for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and (select public.nexus_oauth_client_has_permission('read'::text))
);

drop policy if exists "Users read their own agent activity" on public.nexus_agent_activity;
create policy "Users read their own agent activity"
on public.nexus_agent_activity for select to authenticated
using (
  owner_id = (select auth.uid())
  and (select public.nexus_oauth_client_has_permission('read'::text))
);

drop policy if exists "Artifact owners revoke shares" on public.nexus_agent_artifact_shares;
create policy "Artifact owners revoke shares"
on public.nexus_agent_artifact_shares for update to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('share'::text))
)
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('share'::text))
);

drop policy if exists "Users read their artifact shares" on public.nexus_agent_artifact_shares;
create policy "Users read their artifact shares"
on public.nexus_agent_artifact_shares for select to authenticated
using (
  (select public.nexus_oauth_client_has_permission('read'::text))
  and ((select auth.uid()) = owner_id or (select auth.uid()) = grantee_user_id)
);

drop policy if exists "Owners and shared users read agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners and shared users read agent artifacts"
on public.nexus_agent_artifacts for select to authenticated
using (
  (select public.nexus_oauth_client_has_permission('read'::text))
  and (
    (select auth.uid()) = owner_id
    or exists (
      select 1 from public.nexus_agent_artifact_shares s
      where s.artifact_id = nexus_agent_artifacts.id
        and s.owner_id = nexus_agent_artifacts.owner_id
        and s.grantee_user_id = (select auth.uid())
        and s.revoked_at is null
        and s.permissions && array['read','write','execute']::text[]
    )
  )
);

drop policy if exists "Owners and shared users update agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners and shared users update agent artifacts"
on public.nexus_agent_artifacts for update to authenticated
using (
  (select public.nexus_oauth_client_has_permission('write'::text))
  and (
    (select auth.uid()) = owner_id
    or exists (
      select 1 from public.nexus_agent_artifact_shares s
      where s.artifact_id = nexus_agent_artifacts.id
        and s.owner_id = nexus_agent_artifacts.owner_id
        and s.grantee_user_id = (select auth.uid())
        and s.revoked_at is null
        and 'write'::text = any(s.permissions)
    )
  )
)
with check (
  (select public.nexus_oauth_client_has_permission('write'::text))
  and (
    (select auth.uid()) = owner_id
    or exists (
      select 1 from public.nexus_agent_artifact_shares s
      where s.artifact_id = nexus_agent_artifacts.id
        and s.owner_id = nexus_agent_artifacts.owner_id
        and s.grantee_user_id = (select auth.uid())
        and s.revoked_at is null
        and 'write'::text = any(s.permissions)
    )
  )
);

drop policy if exists "Owners create agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners create agent artifacts"
on public.nexus_agent_artifacts for insert to authenticated
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
  and exists (
    select 1 from public.nexus_agent_workspaces w
    where w.id = nexus_agent_artifacts.workspace_id
      and w.owner_id = (select auth.uid())
  )
);

drop policy if exists "Owners delete agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners delete agent artifacts"
on public.nexus_agent_artifacts for delete to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Artifact owners propose shares" on public.nexus_agent_share_proposals;
create policy "Artifact owners propose shares"
on public.nexus_agent_share_proposals for insert to authenticated
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('share'::text))
  and exists (
    select 1 from public.nexus_agent_artifacts a
    where a.id = nexus_agent_share_proposals.artifact_id
      and a.owner_id = (select auth.uid())
  )
);

drop policy if exists "Users read their own share proposals" on public.nexus_agent_share_proposals;
create policy "Users read their own share proposals"
on public.nexus_agent_share_proposals for select to authenticated
using (
  (select public.nexus_oauth_client_has_permission('share'::text))
  and ((select auth.uid()) = owner_id or (select auth.uid()) = grantee_user_id)
);

drop policy if exists "Users create their own agent workspaces" on public.nexus_agent_workspaces;
create policy "Users create their own agent workspaces"
on public.nexus_agent_workspaces for insert to authenticated
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users delete their own agent workspaces" on public.nexus_agent_workspaces;
create policy "Users delete their own agent workspaces"
on public.nexus_agent_workspaces for delete to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users read their own agent workspaces" on public.nexus_agent_workspaces;
create policy "Users read their own agent workspaces"
on public.nexus_agent_workspaces for select to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('read'::text))
);

drop policy if exists "Users update their own agent workspaces" on public.nexus_agent_workspaces;
create policy "Users update their own agent workspaces"
on public.nexus_agent_workspaces for update to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
)
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users propose their own connector assignments" on public.nexus_connector_assignment_proposals;
create policy "Users propose their own connector assignments"
on public.nexus_connector_assignment_proposals for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
);

drop policy if exists "Users read their own connector assignment proposals" on public.nexus_connector_assignment_proposals;
create policy "Users read their own connector assignment proposals"
on public.nexus_connector_assignment_proposals for select to authenticated
using (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
);

drop policy if exists "Users create own API connections" on public.nexus_user_api_connections;
create policy "Users create own API connections"
on public.nexus_user_api_connections for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users delete own API connections" on public.nexus_user_api_connections;
create policy "Users delete own API connections"
on public.nexus_user_api_connections for delete to authenticated
using (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users read own API connections" on public.nexus_user_api_connections;
create policy "Users read own API connections"
on public.nexus_user_api_connections for select to authenticated
using (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
);

drop policy if exists "Users update own API connections" on public.nexus_user_api_connections;
create policy "Users update own API connections"
on public.nexus_user_api_connections for update to authenticated
using (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
  and (select public.nexus_oauth_client_has_permission('write'::text))
)
with check (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'::text))
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users create their own private app drafts" on public.quantum_app_drafts;
create policy "Users create their own private app drafts"
on public.quantum_app_drafts for insert to authenticated
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users delete their own private app drafts" on public.quantum_app_drafts;
create policy "Users delete their own private app drafts"
on public.quantum_app_drafts for delete to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);

drop policy if exists "Users read their own private app drafts" on public.quantum_app_drafts;
create policy "Users read their own private app drafts"
on public.quantum_app_drafts for select to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('read'::text))
);

drop policy if exists "Users update their own private app drafts" on public.quantum_app_drafts;
create policy "Users update their own private app drafts"
on public.quantum_app_drafts for update to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
)
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'::text))
);
