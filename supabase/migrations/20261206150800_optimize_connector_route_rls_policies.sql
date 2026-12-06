drop policy if exists "Users delete own AI provider routes" on public.nexus_ai_provider_routes;
drop policy if exists "Users insert own AI provider routes" on public.nexus_ai_provider_routes;
drop policy if exists "Users read own AI provider routes" on public.nexus_ai_provider_routes;
drop policy if exists "Users update own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users delete own AI provider routes" on public.nexus_ai_provider_routes for delete to authenticated
using (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false);
create policy "Users insert own AI provider routes" on public.nexus_ai_provider_routes for insert to authenticated
with check (
 owner_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and exists(select 1 from public.nexus_user_api_connections c where c.id=nexus_ai_provider_routes.connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai')
);
create policy "Users read own AI provider routes" on public.nexus_ai_provider_routes for select to authenticated
using (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false);
create policy "Users update own AI provider routes" on public.nexus_ai_provider_routes for update to authenticated
using (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false)
with check (
 owner_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and exists(select 1 from public.nexus_user_api_connections c where c.id=nexus_ai_provider_routes.connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai')
);
drop policy if exists "Registered users insert own connector routes" on public.nexus_connector_routes;
drop policy if exists "Registered users read own connector routes" on public.nexus_connector_routes;
drop policy if exists "Registered users update own connector routes" on public.nexus_connector_routes;
create policy "Registered users insert own connector routes" on public.nexus_connector_routes for insert to authenticated
with check (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false);
create policy "Registered users read own connector routes" on public.nexus_connector_routes for select to authenticated
using (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false);
create policy "Registered users update own connector routes" on public.nexus_connector_routes for update to authenticated
using (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false)
with check (owner_id=(select auth.uid()) and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false);
drop policy if exists "Registered users read founder connector routes" on public.nexus_founder_connector_routes;
create policy "Registered users read founder connector routes" on public.nexus_founder_connector_routes for select to authenticated
using (coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false);
drop policy if exists "Registered users create own API connections" on public.nexus_user_api_connections;
drop policy if exists "Registered users delete own API connections" on public.nexus_user_api_connections;
drop policy if exists "Registered users read own API connections" on public.nexus_user_api_connections;
drop policy if exists "Registered users update own API connections" on public.nexus_user_api_connections;
create policy "Registered users create own API connections" on public.nexus_user_api_connections for insert to authenticated
with check (
 user_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and (select public.nexus_oauth_client_has_permission('connectors'))
 and (select public.nexus_oauth_client_has_permission('write'))
);
create policy "Registered users delete own API connections" on public.nexus_user_api_connections for delete to authenticated
using (
 user_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and (select public.nexus_oauth_client_has_permission('connectors'))
 and (select public.nexus_oauth_client_has_permission('write'))
);
create policy "Registered users read own API connections" on public.nexus_user_api_connections for select to authenticated
using (
 user_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and (select public.nexus_oauth_client_has_permission('connectors'))
);
create policy "Registered users update own API connections" on public.nexus_user_api_connections for update to authenticated
using (
 user_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and (select public.nexus_oauth_client_has_permission('connectors'))
 and (select public.nexus_oauth_client_has_permission('write'))
)
with check (
 user_id=(select auth.uid())
 and coalesce(((select auth.jwt())->>'is_anonymous')::boolean,true)=false
 and (select public.nexus_oauth_client_has_permission('connectors'))
 and (select public.nexus_oauth_client_has_permission('write'))
);