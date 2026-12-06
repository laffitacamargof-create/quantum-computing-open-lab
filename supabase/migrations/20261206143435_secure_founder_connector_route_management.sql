create or replace function public.nexus_set_founder_connector_route(
 p_resource_kind text,p_connector_id uuid,p_expected_revision bigint,p_owner_id uuid,p_founder_key text
) returns public.nexus_founder_connector_routes
language plpgsql security definer set search_path=''
as $function$
declare v_row public.nexus_founder_connector_routes; v_inserted integer:=0;
begin
 if p_owner_id is null or not public.repo_is_founder(p_founder_key) then raise exception 'founder_authorization_required' using errcode='42501'; end if;
 if p_resource_kind not in ('cpu','qpu','storage') then raise exception 'unsupported_founder_slot' using errcode='22023'; end if;
 if p_connector_id is not null and not exists(select 1 from public.nexus_user_api_connections c where c.id=p_connector_id and c.user_id=p_owner_id and c.service_kind=p_resource_kind and c.enabled=true) then raise exception 'founder_connector_missing_or_incompatible' using errcode='22023'; end if;
 insert into public.nexus_founder_connector_routes(resource_kind,connector_id,revision,updated_by,updated_at) values(p_resource_kind,null,1,p_owner_id,now()) on conflict(resource_kind) do nothing;
 get diagnostics v_inserted=row_count;
 select * into v_row from public.nexus_founder_connector_routes where resource_kind=p_resource_kind for update;
 if v_inserted=0 and v_row.revision<>coalesce(p_expected_revision,0) then raise exception 'Founder route changed in another session; reload before saving.' using errcode='40001',detail='expected_revision='||coalesce(p_expected_revision,0)||', current_revision='||v_row.revision; end if;
 update public.nexus_founder_connector_routes set connector_id=p_connector_id,revision=v_row.revision+1,updated_by=p_owner_id,updated_at=now() where resource_kind=p_resource_kind returning * into v_row;
 return v_row;
end
$function$;
revoke all on function public.nexus_set_founder_connector_route(text,uuid,bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.nexus_set_founder_connector_route(text,uuid,bigint,uuid,text) to service_role;
drop function if exists public.nexus_set_founder_connector_route(text,uuid,bigint);
drop policy if exists "Founder admins insert founder connector routes" on public.nexus_founder_connector_routes;
drop policy if exists "Founder admins update founder connector routes" on public.nexus_founder_connector_routes;
revoke insert,update,delete on public.nexus_founder_connector_routes from anon,authenticated;
grant select on public.nexus_founder_connector_routes to authenticated;
