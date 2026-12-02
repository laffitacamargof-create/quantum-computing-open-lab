
drop policy if exists "Users read own Nexus profile" on public.nexus_user_profiles;
create policy "Users read own Nexus profile" on public.nexus_user_profiles
  for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users update own Nexus profile" on public.nexus_user_profiles;
create policy "Users update own Nexus profile" on public.nexus_user_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users read own API connections" on public.nexus_user_api_connections;
create policy "Users read own API connections" on public.nexus_user_api_connections
  for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users create own API connections" on public.nexus_user_api_connections;
create policy "Users create own API connections" on public.nexus_user_api_connections
  for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users update own API connections" on public.nexus_user_api_connections;
create policy "Users update own API connections" on public.nexus_user_api_connections
  for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users delete own API connections" on public.nexus_user_api_connections;
create policy "Users delete own API connections" on public.nexus_user_api_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users read own links" on public.nexus_user_links;
create policy "Users read own links" on public.nexus_user_links
  for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users create own links" on public.nexus_user_links;
create policy "Users create own links" on public.nexus_user_links
  for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users update own links" on public.nexus_user_links;
create policy "Users update own links" on public.nexus_user_links
  for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

drop policy if exists "Users delete own links" on public.nexus_user_links;
create policy "Users delete own links" on public.nexus_user_links
  for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

revoke all on public.nexus_user_profiles from anon, authenticated;
revoke all on public.nexus_user_api_connections from anon, authenticated;
revoke all on public.nexus_user_links from anon, authenticated;

grant select on public.nexus_user_profiles to authenticated;
grant update (display_name, locale, preferences, updated_at) on public.nexus_user_profiles to authenticated;

grant select, delete on public.nexus_user_api_connections to authenticated;
grant insert (user_id, service_kind, provider, endpoint_url, model, auth_type, display_name, enabled, config) on public.nexus_user_api_connections to authenticated;
grant update (service_kind, provider, endpoint_url, model, auth_type, display_name, enabled, config, updated_at) on public.nexus_user_api_connections to authenticated;

grant select, delete on public.nexus_user_links to authenticated;
grant insert (user_id, title, url, link_type) on public.nexus_user_links to authenticated;
grant update (title, url, link_type, updated_at) on public.nexus_user_links to authenticated;
