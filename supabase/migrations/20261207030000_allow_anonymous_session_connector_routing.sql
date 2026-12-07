-- QuOLab Nexus guest-session routing: no separate application user database required.
drop policy if exists "Registered users insert own connector routes" on public.nexus_connector_routes;
drop policy if exists "Registered users read own connector routes" on public.nexus_connector_routes;
drop policy if exists "Registered users update own connector routes" on public.nexus_connector_routes;
create policy "Session owners insert own connector routes" on public.nexus_connector_routes for insert to authenticated with check (owner_id=(select auth.uid()));
create policy "Session owners read own connector routes" on public.nexus_connector_routes for select to authenticated using (owner_id=(select auth.uid()));
create policy "Session owners update own connector routes" on public.nexus_connector_routes for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));

drop policy if exists "Registered users create own API connections" on public.nexus_user_api_connections;
drop policy if exists "Registered users delete own API connections" on public.nexus_user_api_connections;
drop policy if exists "Registered users read own API connections" on public.nexus_user_api_connections;
drop policy if exists "Registered users update own API connections" on public.nexus_user_api_connections;
create policy "Session owners create own API connections" on public.nexus_user_api_connections for insert to authenticated with check (user_id=(select auth.uid()));
create policy "Session owners delete own API connections" on public.nexus_user_api_connections for delete to authenticated using (user_id=(select auth.uid()));
create policy "Session owners read own API connections" on public.nexus_user_api_connections for select to authenticated using (user_id=(select auth.uid()));
create policy "Session owners update own API connections" on public.nexus_user_api_connections for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

drop policy if exists "Users delete own AI provider routes" on public.nexus_ai_provider_routes;
drop policy if exists "Users insert own AI provider routes" on public.nexus_ai_provider_routes;
drop policy if exists "Users read own AI provider routes" on public.nexus_ai_provider_routes;
drop policy if exists "Users update own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Session owners delete own AI provider routes" on public.nexus_ai_provider_routes for delete to authenticated using (owner_id=(select auth.uid()));
create policy "Session owners insert own AI provider routes" on public.nexus_ai_provider_routes for insert to authenticated with check (owner_id=(select auth.uid()) and exists(select 1 from public.nexus_user_api_connections c where c.id=connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai'));
create policy "Session owners read own AI provider routes" on public.nexus_ai_provider_routes for select to authenticated using (owner_id=(select auth.uid()));
create policy "Session owners update own AI provider routes" on public.nexus_ai_provider_routes for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()) and exists(select 1 from public.nexus_user_api_connections c where c.id=connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai'));

drop policy if exists "Registered users read founder connector routes" on public.nexus_founder_connector_routes;
create policy "Active sessions read Founder defaults" on public.nexus_founder_connector_routes for select to authenticated using (true);

create or replace function public.nexus_set_connector_route(p_module_id text,p_resource_kind text,p_connector_ids text[],p_expected_revision bigint default 0)
returns public.nexus_connector_routes language plpgsql set search_path=''
as $function$
declare v_owner uuid:=auth.uid(); v_row public.nexus_connector_routes; v_ids text[]; v_inserted integer:=0;
begin
 if v_owner is null then raise exception 'A valid QuOLab guest session is required to save connector routes' using errcode='42501'; end if;
 if p_module_id not in ('architect','architect-pro','quantum-puzzle','quantum-app','quantum-app-studio') or p_resource_kind not in ('cpu','qpu','storage') then
  raise exception 'Unsupported module or connector slot' using errcode='22023';
 end if;
 select coalesce(array_agg(x.id order by x.first_position),'{}'::text[]) into v_ids
 from (select btrim(u.id) id,min(u.ordinality) first_position from unnest(coalesce(p_connector_ids,'{}'::text[])) with ordinality u(id,ordinality)
       where nullif(btrim(u.id),'') is not null group by btrim(u.id)) x;
 if p_module_id<>'quantum-puzzle' and cardinality(v_ids)>1 then raise exception 'This module accepts only one connector per slot' using errcode='22023'; end if;
 if exists(select 1 from unnest(v_ids) requested(id) left join public.nexus_user_api_connections c on c.id::text=requested.id
           where c.id is null or c.user_id<>v_owner or c.service_kind<>p_resource_kind or c.enabled is not true) then
  raise exception 'A connector is missing, disabled, not owned by this session, or incompatible with the selected slot' using errcode='42501';
 end if;
 insert into public.nexus_connector_routes(owner_id,module_id,resource_kind,connector_ids,revision,updated_at)
 values(v_owner,p_module_id,p_resource_kind,'{}'::text[],1,now()) on conflict(owner_id,module_id,resource_kind) do nothing;
 get diagnostics v_inserted=row_count;
 select * into v_row from public.nexus_connector_routes where owner_id=v_owner and module_id=p_module_id and resource_kind=p_resource_kind for update;
 if v_inserted=0 and v_row.revision<>coalesce(p_expected_revision,0) then
  raise exception 'Route changed in another session. Reload the latest route before saving.' using errcode='40001',
   detail='expected_revision='||coalesce(p_expected_revision,0)||', current_revision='||v_row.revision;
 end if;
 update public.nexus_connector_routes set connector_ids=v_ids,revision=v_row.revision+1,updated_at=now()
 where owner_id=v_owner and module_id=p_module_id and resource_kind=p_resource_kind returning * into v_row;
 return v_row;
end
$function$;
revoke all on function public.nexus_set_connector_route(text,text,text[],bigint) from public,anon;
grant execute on function public.nexus_set_connector_route(text,text,text[],bigint) to authenticated;

create or replace function connector_private.nexus_store_connector_secret(p_connector_id uuid,p_secret text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid:=auth.uid(); v_secret_id uuid;
begin
 if v_uid is null then raise exception 'guest_session_required'; end if;
 if p_connector_id is null or p_secret is null or octet_length(convert_to(p_secret,'UTF8'))<1 or octet_length(convert_to(p_secret,'UTF8'))>65536 then raise exception 'invalid_connector_secret'; end if;
 perform 1 from public.nexus_user_api_connections c where c.id=p_connector_id and c.user_id=v_uid for update;
 if not found then raise exception 'connector_not_found'; end if;
 select l.vault_secret_id into v_secret_id from connector_private.nexus_connector_secret_links l where l.connector_id=p_connector_id and l.owner_id=v_uid for update;
 if found then
  perform vault.update_secret(v_secret_id,p_secret,'quolab-connector-'||p_connector_id::text,'Session-owned QuOLab connector credential',null::uuid);
  update connector_private.nexus_connector_secret_links set updated_at=now() where connector_id=p_connector_id and owner_id=v_uid;
 else
  v_secret_id:=vault.create_secret(p_secret,'quolab-connector-'||p_connector_id::text,'Session-owned QuOLab connector credential',null::uuid);
  insert into connector_private.nexus_connector_secret_links(connector_id,owner_id,vault_secret_id) values(p_connector_id,v_uid,v_secret_id);
 end if;
 update public.nexus_user_api_connections set secret_ref=v_secret_id::text,updated_at=now() where id=p_connector_id and user_id=v_uid;
 return jsonb_build_object('ok',true,'secret_available',true);
end
$function$;

create or replace function connector_private.nexus_delete_connector_secret(p_connector_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid:=auth.uid(); v_secret_id uuid;
begin
 if v_uid is null then raise exception 'guest_session_required'; end if;
 perform 1 from public.nexus_user_api_connections c where c.id=p_connector_id and c.user_id=v_uid for update;
 if not found then raise exception 'connector_not_found'; end if;
 select l.vault_secret_id into v_secret_id from connector_private.nexus_connector_secret_links l where l.connector_id=p_connector_id and l.owner_id=v_uid for update;
 if v_secret_id is not null then
  delete from vault.secrets where id=v_secret_id;
  delete from connector_private.nexus_connector_secret_links where connector_id=p_connector_id and owner_id=v_uid;
 end if;
 update public.nexus_user_api_connections set secret_ref=null,updated_at=now() where id=p_connector_id and user_id=v_uid;
 return jsonb_build_object('ok',true,'secret_available',false);
end
$function$;
grant execute on function public.nexus_store_connector_secret(uuid,text) to authenticated;
grant execute on function public.nexus_delete_connector_secret(uuid) to authenticated;
