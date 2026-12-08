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
  if old.service_kind='ai' then
   update public.nexus_ai_provider_routes
      set enabled=false,updated_at=now()
    where owner_id=old.user_id and connector_id=old.id;
  end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end
$function$;
revoke all on function private.nexus_cleanup_connector_routes() from public,anon,authenticated;