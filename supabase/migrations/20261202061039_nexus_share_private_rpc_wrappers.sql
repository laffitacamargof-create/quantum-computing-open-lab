-- Keep share-decision SECURITY DEFINER implementations outside the exposed public schema.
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
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = auth.uid() and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;
  select * into proposal
    from public.nexus_agent_share_proposals
   where id = p_proposal_id
   for update;
  if not found or proposal.grantee_user_id <> auth.uid() then
    raise exception 'share_proposal_not_owned';
  end if;
  if proposal.status <> 'proposed' then
    raise exception 'share_proposal_not_pending';
  end if;
  insert into public.nexus_agent_artifact_shares
    (artifact_id, owner_id, grantee_user_id, permissions)
  values
    (proposal.artifact_id, proposal.owner_id, proposal.grantee_user_id, proposal.permissions)
  on conflict (artifact_id, grantee_user_id)
  do update set permissions = excluded.permissions, revoked_at = null
  returning id into share_id;
  update public.nexus_agent_share_proposals
     set status = 'approved', reviewed_at = now()
   where id = p_proposal_id;
  return share_id;
end;
$$;

create or replace function connector_private.nexus_reject_agent_share(p_proposal_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  proposal public.nexus_agent_share_proposals%rowtype;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = auth.uid() and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;
  select * into proposal
    from public.nexus_agent_share_proposals
   where id = p_proposal_id
   for update;
  if not found or proposal.grantee_user_id <> auth.uid() then
    raise exception 'share_proposal_not_owned';
  end if;
  if proposal.status <> 'proposed' then
    raise exception 'share_proposal_not_pending';
  end if;
  update public.nexus_agent_share_proposals
     set status = 'rejected', reviewed_at = now()
   where id = p_proposal_id;
  return true;
end;
$$;

create or replace function connector_private.nexus_cancel_agent_share(p_proposal_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  proposal public.nexus_agent_share_proposals%rowtype;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if not exists (
    select 1 from public.nexus_user_profiles p
    where p.user_id = auth.uid() and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required';
  end if;
  select * into proposal
    from public.nexus_agent_share_proposals
   where id = p_proposal_id
   for update;
  if not found or proposal.owner_id <> auth.uid() then
    raise exception 'share_proposal_not_owned';
  end if;
  if proposal.status <> 'proposed' then
    raise exception 'share_proposal_not_pending';
  end if;
  update public.nexus_agent_share_proposals
     set status = 'cancelled', reviewed_at = now()
   where id = p_proposal_id;
  return true;
end;
$$;

grant usage on schema connector_private to authenticated;
revoke all on function connector_private.nexus_approve_agent_share(uuid) from public, anon, service_role;
grant execute on function connector_private.nexus_approve_agent_share(uuid) to authenticated;
revoke all on function connector_private.nexus_reject_agent_share(uuid) from public, anon, service_role;
grant execute on function connector_private.nexus_reject_agent_share(uuid) to authenticated;
revoke all on function connector_private.nexus_cancel_agent_share(uuid) from public, anon, service_role;
grant execute on function connector_private.nexus_cancel_agent_share(uuid) to authenticated;

drop function public.nexus_approve_agent_share(uuid);
create function public.nexus_approve_agent_share(p_proposal_id uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_approve_agent_share(p_proposal_id);
$$;
revoke all on function public.nexus_approve_agent_share(uuid) from public, anon, service_role;
grant execute on function public.nexus_approve_agent_share(uuid) to authenticated;

drop function public.nexus_reject_agent_share(uuid);
create function public.nexus_reject_agent_share(p_proposal_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_reject_agent_share(p_proposal_id);
$$;
revoke all on function public.nexus_reject_agent_share(uuid) from public, anon, service_role;
grant execute on function public.nexus_reject_agent_share(uuid) to authenticated;

drop function public.nexus_cancel_agent_share(uuid);
create function public.nexus_cancel_agent_share(p_proposal_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_cancel_agent_share(p_proposal_id);
$$;
revoke all on function public.nexus_cancel_agent_share(uuid) from public, anon, service_role;
grant execute on function public.nexus_cancel_agent_share(uuid) to authenticated;
