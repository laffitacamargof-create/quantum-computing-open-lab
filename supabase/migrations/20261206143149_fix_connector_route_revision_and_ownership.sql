create or replace function public.nexus_set_connector_route(p_module_id text,p_resource_kind text,p_connector_ids text[],p_expected_revision bigint default 0)
returns public.nexus_connector_routes language plpgsql set search_path=''
as $function$
declare v_owner uuid:=auth.uid(); v_row public.nexus_connector_routes; v_ids text[]:=coalesce(p_connector_ids,'{}'::text[]); v_inserted integer:=0;
begin
 if v_owner is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then raise exception 'Registered authentication required to save connector routes' using errcode='42501'; end if;
 if p_module_id not in ('architect','architect-pro','quantum-puzzle','quantum-app-studio') or p_resource_kind not in ('cpu','qpu','storage') then raise exception 'Unsupported module or connector slot' using errcode='22023'; end if;
 if p_module_id='quantum-puzzle' and p_resource_kind='storage' then raise exception 'Quantum Puzzle does not support storage routing' using errcode='22023'; end if;
 if p_module_id<>'quantum-puzzle' and cardinality(v_ids)>1 then raise exception 'This module accepts only one connector per slot' using errcode='22023'; end if;
 if cardinality(v_ids)>0 and array_position(v_ids,null) is not null then raise exception 'Connector IDs cannot contain null values' using errcode='22023'; end if;
 if exists(select 1 from unnest(v_ids) as requested(id) left join public.nexus_user_api_connections c on c.id::text=requested.id where c.id is null or c.user_id<>v_owner or c.service_kind<>p_resource_kind or c.enabled is not true) then raise exception 'A connector is missing, disabled, not owned by this user, or incompatible with the selected slot' using errcode='42501'; end if;
 insert into public.nexus_connector_routes(owner_id,module_id,resource_kind,connector_ids,revision,updated_at) values(v_owner,p_module_id,p_resource_kind,'{}'::text[],1,now()) on conflict(owner_id,module_id,resource_kind) do nothing;
 get diagnostics v_inserted=row_count;
 select * into v_row from public.nexus_connector_routes where owner_id=v_owner and module_id=p_module_id and resource_kind=p_resource_kind for update;
 if v_inserted=0 and v_row.revision<>coalesce(p_expected_revision,0) then raise exception 'Route changed in another session. Reload the latest route before saving.' using errcode='40001',detail='expected_revision='||coalesce(p_expected_revision,0)||', current_revision='||v_row.revision; end if;
 update public.nexus_connector_routes set connector_ids=v_ids,revision=v_row.revision+1,updated_at=now() where owner_id=v_owner and module_id=p_module_id and resource_kind=p_resource_kind returning * into v_row;
 return v_row;
end
$function$;

create or replace function public.nexus_set_founder_connector_route(p_resource_kind text,p_connector_id uuid,p_expected_revision bigint default 0)
returns public.nexus_founder_connector_routes language plpgsql set search_path=''
as $function$
declare v_uid uuid:=auth.uid(); v_row public.nexus_founder_connector_routes; v_inserted integer:=0;
begin
 if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then raise exception 'registered_user_required' using errcode='42501'; end if;
 if not exists(select 1 from public.nexus_user_profiles p where p.user_id=v_uid and p.role='admin' and p.account_status='active') then raise exception 'founder_admin_required' using errcode='42501'; end if;
 if p_resource_kind not in ('cpu','qpu','storage') then raise exception 'unsupported_founder_slot' using errcode='22023'; end if;
 if p_connector_id is not null and not exists(select 1 from public.nexus_user_api_connections c where c.id=p_connector_id and c.user_id=v_uid and c.service_kind=p_resource_kind and c.enabled=true) then raise exception 'founder_connector_missing_or_incompatible' using errcode='22023'; end if;
 insert into public.nexus_founder_connector_routes(resource_kind,connector_id,revision,updated_by,updated_at) values(p_resource_kind,null,1,v_uid,now()) on conflict(resource_kind) do nothing;
 get diagnostics v_inserted=row_count;
 select * into v_row from public.nexus_founder_connector_routes where resource_kind=p_resource_kind for update;
 if v_inserted=0 and v_row.revision<>coalesce(p_expected_revision,0) then raise exception 'Founder route changed in another session; reload before saving.' using errcode='40001',detail='expected_revision='||coalesce(p_expected_revision,0)||', current_revision='||v_row.revision; end if;
 update public.nexus_founder_connector_routes set connector_id=p_connector_id,revision=v_row.revision+1,updated_by=v_uid,updated_at=now() where resource_kind=p_resource_kind returning * into v_row;
 return v_row;
end
$function$;
drop policy if exists "Users insert own connector routes" on public.nexus_connector_routes;
drop policy if exists "Users update own connector routes" on public.nexus_connector_routes;
create policy "Registered users insert own connector routes" on public.nexus_connector_routes for insert to authenticated with check(owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false);
create policy "Registered users update own connector routes" on public.nexus_connector_routes for update to authenticated using(owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false) with check(owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false);
revoke all on function public.nexus_set_connector_route(text,text,text[],bigint) from public,anon;
grant execute on function public.nexus_set_connector_route(text,text,text[],bigint) to authenticated;
revoke all on function public.nexus_set_founder_connector_route(text,uuid,bigint) from public,anon;
grant execute on function public.nexus_set_founder_connector_route(text,uuid,bigint) to authenticated;
