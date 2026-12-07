create or replace function private.nexus_cleanup_connector_routes()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare v_id text := old.id::text;
begin
 if tg_op='DELETE' or (old.enabled is true and new.enabled is false) or old.service_kind is distinct from new.service_kind then
  update public.nexus_connector_routes
     set connector_ids=array_remove(connector_ids,v_id),
         revision=revision+1,
         updated_at=now()
   where owner_id=old.user_id
     and v_id=any(connector_ids);
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end
$function$;
revoke all on function private.nexus_cleanup_connector_routes() from public,anon,authenticated;
drop trigger if exists nexus_cleanup_routes_after_connector_update on public.nexus_user_api_connections;
create trigger nexus_cleanup_routes_after_connector_update
after update of enabled,service_kind on public.nexus_user_api_connections
for each row
when (old.enabled is distinct from new.enabled or old.service_kind is distinct from new.service_kind)
execute function private.nexus_cleanup_connector_routes();
drop trigger if exists nexus_cleanup_routes_after_connector_delete on public.nexus_user_api_connections;
create trigger nexus_cleanup_routes_after_connector_delete
after delete on public.nexus_user_api_connections
for each row execute function private.nexus_cleanup_connector_routes();