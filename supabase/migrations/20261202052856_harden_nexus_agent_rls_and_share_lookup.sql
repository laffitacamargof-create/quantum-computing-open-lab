
-- Prevent Supabase anonymous-auth sessions from using the agent tables.
-- Also correct the correlated artifact-share lookup: the old unqualified id
-- resolved to the share row id rather than the artifact row id.
alter policy "Users read their own agent activity" on public.nexus_agent_activity
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
alter policy "Users append their own agent activity" on public.nexus_agent_activity
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');

alter policy "Users read their own private app drafts" on public.quantum_app_drafts
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
alter policy "Users create their own private app drafts" on public.quantum_app_drafts
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
alter policy "Users update their own private app drafts" on public.quantum_app_drafts
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true')
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
alter policy "Users delete their own private app drafts" on public.quantum_app_drafts
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');

alter policy "Users read their own connector assignment proposals" on public.nexus_connector_assignment_proposals
  using ((select auth.uid()) = user_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
alter policy "Users propose their own connector assignments" on public.nexus_connector_assignment_proposals
  with check ((select auth.uid()) = user_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');

alter policy "Users manage their own agent workspaces" on public.nexus_agent_workspaces
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true')
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');

alter policy "Owners create agent artifacts" on public.nexus_agent_artifacts
  with check (
    (select auth.uid()) = owner_id
    and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
    and exists (select 1 from public.nexus_agent_workspaces w where w.id = nexus_agent_artifacts.workspace_id and w.owner_id = (select auth.uid()))
  );
alter policy "Owners delete agent artifacts" on public.nexus_agent_artifacts
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
alter policy "Owners and shared users read agent artifacts" on public.nexus_agent_artifacts
  using (
    coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
    and (
      (select auth.uid()) = owner_id
      or exists (
        select 1 from public.nexus_agent_artifact_shares s
        where s.artifact_id = nexus_agent_artifacts.id
          and s.owner_id = nexus_agent_artifacts.owner_id
          and s.grantee_user_id = (select auth.uid())
          and s.revoked_at is null
          and 'read' = any(s.permissions)
      )
    )
  );
alter policy "Owners and shared users update agent artifacts" on public.nexus_agent_artifacts
  using (
    coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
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
    coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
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

alter policy "Users read their artifact shares" on public.nexus_agent_artifact_shares
  using (coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true' and ((select auth.uid()) = owner_id or (select auth.uid()) = grantee_user_id));
alter policy "Artifact owners revoke shares" on public.nexus_agent_artifact_shares
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true')
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');

alter policy "Users read their own share proposals" on public.nexus_agent_share_proposals
  using (coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true' and ((select auth.uid()) = owner_id or (select auth.uid()) = grantee_user_id));
alter policy "Artifact owners propose shares" on public.nexus_agent_share_proposals
  with check (
    (select auth.uid()) = owner_id
    and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true'
    and exists (select 1 from public.nexus_agent_artifacts a where a.id = nexus_agent_share_proposals.artifact_id and a.owner_id = (select auth.uid()))
  );

create or replace function public.nexus_approve_agent_share(p_proposal_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare proposal public.nexus_agent_share_proposals%rowtype; share_id uuid;
begin
 if coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'true' then raise exception 'signed_in_user_required'; end if;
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

create or replace function public.nexus_reject_agent_share(p_proposal_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare proposal public.nexus_agent_share_proposals%rowtype;
begin
 if coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'true' then raise exception 'signed_in_user_required'; end if;
 select * into proposal from public.nexus_agent_share_proposals where id=p_proposal_id for update;
 if not found or proposal.grantee_user_id <> (select auth.uid()) then raise exception 'share_proposal_not_owned'; end if;
 if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
 update public.nexus_agent_share_proposals set status='rejected',reviewed_at=now() where id=p_proposal_id;
 return true;
end;
$$;

create or replace function public.nexus_cancel_agent_share(p_proposal_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare proposal public.nexus_agent_share_proposals%rowtype;
begin
 if coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'true' then raise exception 'signed_in_user_required'; end if;
 select * into proposal from public.nexus_agent_share_proposals where id=p_proposal_id for update;
 if not found or proposal.owner_id <> (select auth.uid()) then raise exception 'share_proposal_not_owned'; end if;
 if proposal.status <> 'proposed' then raise exception 'share_proposal_not_pending'; end if;
 update public.nexus_agent_share_proposals set status='cancelled',reviewed_at=now() where id=p_proposal_id;
 return true;
end;
$$;

revoke all on function public.nexus_approve_agent_share(uuid) from public, anon;
grant execute on function public.nexus_approve_agent_share(uuid) to authenticated;
revoke all on function public.nexus_reject_agent_share(uuid) from public, anon;
grant execute on function public.nexus_reject_agent_share(uuid) to authenticated;
revoke all on function public.nexus_cancel_agent_share(uuid) from public, anon;
grant execute on function public.nexus_cancel_agent_share(uuid) to authenticated;
