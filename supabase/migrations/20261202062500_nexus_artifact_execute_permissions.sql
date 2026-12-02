-- Add a distinct execution grant. Write and execute grants both imply read access.
alter table public.nexus_agent_share_proposals
  drop constraint if exists nexus_agent_share_proposals_permissions_check;
alter table public.nexus_agent_share_proposals
  add constraint nexus_agent_share_proposals_permissions_check
  check (
    cardinality(permissions) between 1 and 3
    and permissions <@ array['read','write','execute']::text[]
  );

alter table public.nexus_agent_artifact_shares
  add constraint nexus_agent_artifact_shares_permissions_check
  check (
    cardinality(permissions) between 1 and 3
    and permissions <@ array['read','write','execute']::text[]
  );

drop policy if exists "Owners and shared users read agent artifacts" on public.nexus_agent_artifacts;
create policy "Owners and shared users read agent artifacts"
on public.nexus_agent_artifacts
for select to authenticated
using (
  coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false
  and (
    (select auth.uid()) = owner_id
    or exists (
      select 1
      from public.nexus_agent_artifact_shares s
      where s.artifact_id = nexus_agent_artifacts.id
        and s.owner_id = nexus_agent_artifacts.owner_id
        and s.grantee_user_id = (select auth.uid())
        and s.revoked_at is null
        and s.permissions && array['read','write','execute']::text[]
    )
  )
);
