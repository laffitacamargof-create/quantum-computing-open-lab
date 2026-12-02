-- Keep App Studio readiness and optimistic versions under the trusted MCP service.
-- Owners may edit draft content, but cannot self-mark code as tested/ready or forge versions.
create or replace function public.nexus_guard_app_draft_workflow_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_role text := coalesce(auth.role(), '');
  content_changed boolean := false;
begin
  if request_role = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status is distinct from 'draft' or new.version is distinct from 1 then
      raise exception 'nexus_app_draft_initial_state_requires_service_role'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    raise exception 'nexus_app_draft_owner_change_requires_service_role'
      using errcode = '42501';
  end if;
  if new.version is distinct from old.version then
    raise exception 'nexus_app_draft_version_change_requires_service_role'
      using errcode = '42501';
  end if;
  if new.status is distinct from old.status and new.status is distinct from 'draft' then
    raise exception 'nexus_app_draft_readiness_change_requires_service_role'
      using errcode = '42501';
  end if;

  content_changed :=
    new.name is distinct from old.name or
    new.description is distinct from old.description or
    new.python_code is distinct from old.python_code or
    new.html_code is distinct from old.html_code or
    new.server_url is distinct from old.server_url or
    new.manifest is distinct from old.manifest or
    new.nexus_slot is distinct from old.nexus_slot or
    new.nexus_connector_id is distinct from old.nexus_connector_id;

  if content_changed then
    new.status := 'draft';
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists nexus_guard_app_draft_workflow_fields
  on public.quantum_app_drafts;

create trigger nexus_guard_app_draft_workflow_fields
before insert or update on public.quantum_app_drafts
for each row
execute function public.nexus_guard_app_draft_workflow_fields();

revoke all on function public.nexus_guard_app_draft_workflow_fields()
  from public, anon, authenticated;
grant execute on function public.nexus_guard_app_draft_workflow_fields()
  to service_role;
