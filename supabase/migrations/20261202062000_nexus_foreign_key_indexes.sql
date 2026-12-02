-- Cover the foreign-key columns used by joins and cascading deletes.
create index if not exists nexus_connector_secret_links_owner_id_idx
  on connector_private.nexus_connector_secret_links(owner_id);

create index if not exists quantum_app_draft_link_tokens_draft_id_idx
  on private.quantum_app_draft_link_tokens(draft_id);

create index if not exists nexus_agent_artifact_shares_owner_id_idx
  on public.nexus_agent_artifact_shares(owner_id);

create index if not exists nexus_agent_artifact_shares_grantee_user_id_idx
  on public.nexus_agent_artifact_shares(grantee_user_id);

create index if not exists nexus_agent_share_proposals_artifact_id_idx
  on public.nexus_agent_share_proposals(artifact_id);

create index if not exists nexus_agent_share_proposals_grantee_user_id_idx
  on public.nexus_agent_share_proposals(grantee_user_id);

create index if not exists nexus_connector_assignment_proposals_connector_id_idx
  on public.nexus_connector_assignment_proposals(connector_id);
