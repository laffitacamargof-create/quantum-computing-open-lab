drop policy if exists "Founder admins insert founder connector routes" on public.nexus_founder_connector_routes;
create policy "Founder admins insert founder connector routes"
on public.nexus_founder_connector_routes for insert to authenticated
with check (
  updated_by=(select auth.uid())
  and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
  and exists (select 1 from public.nexus_user_profiles p
    where p.user_id=(select auth.uid()) and p.role='admin' and p.account_status='active')
);
drop policy if exists "Founder admins update founder connector routes" on public.nexus_founder_connector_routes;
create policy "Founder admins update founder connector routes"
on public.nexus_founder_connector_routes for update to authenticated
using (
  coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
  and exists (select 1 from public.nexus_user_profiles p
    where p.user_id=(select auth.uid()) and p.role='admin' and p.account_status='active')
)
with check (
  updated_by=(select auth.uid())
  and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
  and exists (select 1 from public.nexus_user_profiles p
    where p.user_id=(select auth.uid()) and p.role='admin' and p.account_status='active')
);
grant insert,update on public.nexus_founder_connector_routes to authenticated;

drop policy if exists "Users read own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users read own AI provider routes" on public.nexus_ai_provider_routes
for select to authenticated using (
  owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
);
drop policy if exists "Users insert own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users insert own AI provider routes" on public.nexus_ai_provider_routes
for insert to authenticated with check (
  owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
  and exists (select 1 from public.nexus_user_api_connections c
    where c.id=connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai')
);
drop policy if exists "Users update own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users update own AI provider routes" on public.nexus_ai_provider_routes
for update to authenticated using (
  owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
)
with check (
  owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
  and exists (select 1 from public.nexus_user_api_connections c
    where c.id=connector_id and c.user_id=(select auth.uid()) and c.service_kind='ai')
);
drop policy if exists "Users delete own AI provider routes" on public.nexus_ai_provider_routes;
create policy "Users delete own AI provider routes" on public.nexus_ai_provider_routes
for delete to authenticated using (
  owner_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,true)=false
);