-- Keep privileged Vault functions in a non-exposed schema; public RPCs are invoker wrappers.
create or replace function connector_private.nexus_store_connector_secret(
  p_connector_id uuid,
  p_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_secret_id uuid;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;
  if p_connector_id is null
     or p_secret is null
     or octet_length(convert_to(p_secret, 'UTF8')) < 1
     or octet_length(convert_to(p_secret, 'UTF8')) > 65536 then
    raise exception 'invalid_connector_secret';
  end if;

  perform 1
    from public.nexus_user_api_connections c
   where c.id = p_connector_id
     and c.user_id = v_uid
   for update;
  if not found then
    raise exception 'connector_not_found';
  end if;

  select l.vault_secret_id
    into v_secret_id
    from connector_private.nexus_connector_secret_links l
   where l.connector_id = p_connector_id
     and l.owner_id = v_uid
   for update;

  if found then
    perform vault.update_secret(
      v_secret_id,
      p_secret,
      'quolab-connector-' || p_connector_id::text,
      'User-owned QuOLab connector credential',
      null::uuid
    );
    update connector_private.nexus_connector_secret_links
       set updated_at = now()
     where connector_id = p_connector_id
       and owner_id = v_uid;
  else
    v_secret_id := vault.create_secret(
      p_secret,
      'quolab-connector-' || p_connector_id::text,
      'User-owned QuOLab connector credential',
      null::uuid
    );
    insert into connector_private.nexus_connector_secret_links
      (connector_id, owner_id, vault_secret_id)
    values
      (p_connector_id, v_uid, v_secret_id);
  end if;

  update public.nexus_user_api_connections
     set secret_ref = v_secret_id::text,
         updated_at = now()
   where id = p_connector_id
     and user_id = v_uid;

  return jsonb_build_object('ok', true, 'secret_available', true);
end;
$$;

create or replace function connector_private.nexus_delete_connector_secret(p_connector_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_secret_id uuid;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'signed_in_user_required';
  end if;

  perform 1
    from public.nexus_user_api_connections c
   where c.id = p_connector_id
     and c.user_id = v_uid
   for update;
  if not found then
    raise exception 'connector_not_found';
  end if;

  select l.vault_secret_id
    into v_secret_id
    from connector_private.nexus_connector_secret_links l
   where l.connector_id = p_connector_id
     and l.owner_id = v_uid
   for update;

  if v_secret_id is not null then
    delete from vault.secrets where id = v_secret_id;
    delete from connector_private.nexus_connector_secret_links
     where connector_id = p_connector_id and owner_id = v_uid;
  end if;

  update public.nexus_user_api_connections
     set secret_ref = null,
         updated_at = now()
   where id = p_connector_id and user_id = v_uid;

  return jsonb_build_object('ok', true, 'secret_available', false);
end;
$$;

grant usage on schema connector_private to authenticated;
revoke all on function connector_private.nexus_store_connector_secret(uuid, text) from public, anon, service_role;
grant execute on function connector_private.nexus_store_connector_secret(uuid, text) to authenticated;
revoke all on function connector_private.nexus_delete_connector_secret(uuid) from public, anon, service_role;
grant execute on function connector_private.nexus_delete_connector_secret(uuid) to authenticated;

drop function public.nexus_store_connector_secret(uuid, text);
create function public.nexus_store_connector_secret(p_connector_id uuid, p_secret text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_store_connector_secret(p_connector_id, p_secret);
$$;
revoke all on function public.nexus_store_connector_secret(uuid, text) from public, anon, service_role;
grant execute on function public.nexus_store_connector_secret(uuid, text) to authenticated;

drop function public.nexus_delete_connector_secret(uuid);
create function public.nexus_delete_connector_secret(p_connector_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select connector_private.nexus_delete_connector_secret(p_connector_id);
$$;
revoke all on function public.nexus_delete_connector_secret(uuid) from public, anon, service_role;
grant execute on function public.nexus_delete_connector_secret(uuid) to authenticated;
