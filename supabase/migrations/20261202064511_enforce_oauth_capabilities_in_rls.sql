create or replace function public.nexus_oauth_client_has_permission(p_permission text)
returns boolean
language sql
stable
security invoker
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
revoke all on function public.nexus_oauth_client_has_permission(text) from public, anon, service_role;
grant execute on function public.nexus_oauth_client_has_permission(text) to authenticated;

-- Activity is visible to readers and appendable by any authorized client action.
drop policy if exists "Users read their own agent activity" on public.nexus_agent_activity;
create policy "Users read their own agent activity"
on public.nexus_agent_activity for select to authenticated
using (owner_id = (select auth.uid()) and (select public.nexus_oauth_client_has_permission('read')));
drop policy if exists "Users append their own agent activity" on public.nexus_agent_activity;
create policy "Users append their own agent activity"
on public.nexus_agent_activity for insert to authenticated
with check (owner_id = (select auth.uid()) and (select public.nexus_oauth_client_has_permission('read')));

-- Artifact share metadata is readable with read access; changing shares requires share access.
drop policy if exists "Users read their artifact shares" on public.nexus_agent_artifact_shares;
create policy "Users read their artifact shares"
on public.nexus_agent_artifact_shares for select to authenticated
using (
  (select public.nexus_oauth_client_has_permission('read'))
  and ((select auth.uid()) = owner_id or (select auth.uid()) = grantee_user_id)
);
drop policy if exists "Artifact owners revoke shares" on public.nexus_agent_artifact_shares;
create policy "Artifact owners revoke shares"
on public.nexus_agent_artifact_shares for update to authenticated
using (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('share'))
)
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('share'))
);

-- Artifact read/write grants are enforced both by the share record and OAuth client capability.
drop policy if exists "Owners and shared users read agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners and shared users read agent artifacts"
on public.nexus_agent_artifacts for select to authenticated
using (
  (select public.nexus_oauth_client_has_permission('read'))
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
  (select public.nexus_oauth_client_has_permission('write'))
  and (
    (select auth.uid()) = owner_id
    or exists (
      select 1 from public.nexus_agent_artifact_shares s
      where s.artifact_id = nexus_agent_artifacts.id
        and s.owner_id = nexus_agent_artifacts.owner_id
        and s.grantee_user_id = (select auth.uid())
        and s.revoked_at is null
        and 'write' = any(s.permissions)
    )
  )
)
with check (
  (select public.nexus_oauth_client_has_permission('write'))
  and (
    (select auth.uid()) = owner_id
    or exists (
      select 1 from public.nexus_agent_artifact_shares s
      where s.artifact_id = nexus_agent_artifacts.id
        and s.owner_id = nexus_agent_artifacts.owner_id
        and s.grantee_user_id = (select auth.uid())
        and s.revoked_at is null
        and 'write' = any(s.permissions)
    )
  )
);
drop policy if exists "Owners create agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners create agent artifacts"
on public.nexus_agent_artifacts for insert to authenticated
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('write'))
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
  and (select public.nexus_oauth_client_has_permission('write'))
);

-- Workspaces have separate read and write policies rather than one broad ALL policy.
drop policy if exists "Users manage their own agent workspaces" on public.nexus_agent_workspaces;
create policy "Users read their own agent workspaces"
on public.nexus_agent_workspaces for select to authenticated
using ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('read')));
create policy "Users create their own agent workspaces"
on public.nexus_agent_workspaces for insert to authenticated
with check ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')));
create policy "Users update their own agent workspaces"
on public.nexus_agent_workspaces for update to authenticated
using ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')))
with check ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')));
create policy "Users delete their own agent workspaces"
on public.nexus_agent_workspaces for delete to authenticated
using ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')));

-- Sharing proposals are visible and mutable only to clients granted share capability.
drop policy if exists "Users read their own share proposals" on public.nexus_agent_share_proposals;
create policy "Users read their own share proposals"
on public.nexus_agent_share_proposals for select to authenticated
using (
  (select public.nexus_oauth_client_has_permission('share'))
  and ((select auth.uid()) = owner_id or (select auth.uid()) = grantee_user_id)
);
drop policy if exists "Artifact owners propose shares" on public.nexus_agent_share_proposals;
create policy "Artifact owners propose shares"
on public.nexus_agent_share_proposals for insert to authenticated
with check (
  (select auth.uid()) = owner_id
  and (select public.nexus_oauth_client_has_permission('share'))
  and exists (
    select 1 from public.nexus_agent_artifacts a
    where a.id = nexus_agent_share_proposals.artifact_id
      and a.owner_id = (select auth.uid())
  )
);

-- Connector assignment proposals require connectors capability.
drop policy if exists "Users read their own connector assignment proposals" on public.nexus_connector_assignment_proposals;
create policy "Users read their own connector assignment proposals"
on public.nexus_connector_assignment_proposals for select to authenticated
using ((select auth.uid()) = user_id and (select public.nexus_oauth_client_has_permission('connectors')));
drop policy if exists "Users propose their own connector assignments" on public.nexus_connector_assignment_proposals;
create policy "Users propose their own connector assignments"
on public.nexus_connector_assignment_proposals for insert to authenticated
with check ((select auth.uid()) = user_id and (select public.nexus_oauth_client_has_permission('connectors')));

-- App drafts require read to inspect and write to create, update or delete.
drop policy if exists "Users read their own private app drafts" on public.quantum_app_drafts;
create policy "Users read their own private app drafts"
on public.quantum_app_drafts for select to authenticated
using ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('read')));
drop policy if exists "Users create their own private app drafts" on public.quantum_app_drafts;
create policy "Users create their own private app drafts"
on public.quantum_app_drafts for insert to authenticated
with check ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')));
drop policy if exists "Users update their own private app drafts" on public.quantum_app_drafts;
create policy "Users update their own private app drafts"
on public.quantum_app_drafts for update to authenticated
using ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')))
with check ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')));
drop policy if exists "Users delete their own private app drafts" on public.quantum_app_drafts;
create policy "Users delete their own private app drafts"
on public.quantum_app_drafts for delete to authenticated
using ((select auth.uid()) = owner_id and (select public.nexus_oauth_client_has_permission('write')));

-- Connector metadata is readable with connectors permission. Mutating a connection requires both connectors and write.
drop policy if exists "Users read own API connections" on public.nexus_user_api_connections;
create policy "Users read own API connections"
on public.nexus_user_api_connections for select to authenticated
using ((select auth.uid()) = user_id and (select public.nexus_oauth_client_has_permission('connectors')));
drop policy if exists "Users create own API connections" on public.nexus_user_api_connections;
create policy "Users create own API connections"
on public.nexus_user_api_connections for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'))
  and (select public.nexus_oauth_client_has_permission('write'))
);
drop policy if exists "Users update own API connections" on public.nexus_user_api_connections;
create policy "Users update own API connections"
on public.nexus_user_api_connections for update to authenticated
using (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'))
  and (select public.nexus_oauth_client_has_permission('write'))
)
with check (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'))
  and (select public.nexus_oauth_client_has_permission('write'))
);
drop policy if exists "Users delete own API connections" on public.nexus_user_api_connections;
create policy "Users delete own API connections"
on public.nexus_user_api_connections for delete to authenticated
using (
  (select auth.uid()) = user_id
  and (select public.nexus_oauth_client_has_permission('connectors'))
  and (select public.nexus_oauth_client_has_permission('write'))
);

-- SECURITY DEFINER share RPCs must enforce the same capability because they bypass table RLS.
create or replace function connector_private.nexus_approve_agent_share(p_proposal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  proposal public.nexus_agent_share_proposals%rowtype;
  share_id uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if not public.nexus_oauth_client_has_permission('share') then
    raise exception 'oauth_client_permission_denied';
  end if;
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = auth.uid() and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;
  select * into proposal from public.nexus_agent_share_proposals where id = p_proposal_id for update;
  if not found or proposal.grantee_user_id <> auth.uid() then
    raise exception 'share_proposal_not_owned';
  end if;
  if proposal.status <> 'proposed' then
    raise exception 'share_proposal_not_pending';
  end if;
  insert into public.nexus_agent_artifact_shares (artifact_id, owner_id, grantee_user_id, permissions)
  values (proposal.artifact_id, proposal.owner_id, proposal.grantee_user_id, proposal.permissions)
  on conflict (artifact_id, grantee_user_id)
  do update set permissions = excluded.permissions, revoked_at = null
  returning id into share_id;
  update public.nexus_agent_share_proposals set status = 'approved', reviewed_at = now() where id = p_proposal_id;
  return share_id;
end;
$$;

create or replace function connector_private.nexus_reject_agent_share(p_proposal_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare proposal public.nexus_agent_share_proposals%rowtype;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if not public.nexus_oauth_client_has_permission('share') then
    raise exception 'oauth_client_permission_denied';
  end if;
  if not exists (select 1 from public.nexus_user_profiles p where p.user_id = auth.uid() and p.account_status = 'active') then
    raise exception 'active_user_profile_required';
  end if;
  select * into proposal from public.nexus_agent_share_proposals where id = p_proposal_id for update;
  if not found or proposal.grantee_user_id <> auth.uid() then raise exception 'share_proposal_not_owned'; end if;
  if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
  update public.nexus_agent_share_proposals set status = 'rejected', reviewed_at = now() where id = p_proposal_id;
  return true;
end;
$$;

create or replace function connector_private.nexus_cancel_agent_share(p_proposal_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare proposal public.nexus_agent_share_proposals%rowtype;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if not public.nexus_oauth_client_has_permission('share') then
    raise exception 'oauth_client_permission_denied';
  end if;
  if not exists (select 1 from public.nexus_user_profiles p where p.user_id = auth.uid() and p.account_status = 'active') then
    raise exception 'active_user_profile_required';
  end if;
  select * into proposal from public.nexus_agent_share_proposals where id = p_proposal_id for update;
  if not found or proposal.owner_id <> auth.uid() then raise exception 'share_proposal_not_owned'; end if;
  if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
  update public.nexus_agent_share_proposals set status = 'cancelled', reviewed_at = now() where id = p_proposal_id;
  return true;
end;
$$;

notify pgrst, 'reload schema';
