-- Restore authenticated-session writes for QuOLab Nexus connector metadata.
-- Row-level security remains enabled and continues to restrict every row to auth.uid().
-- Supabase anonymous Auth sessions use the authenticated Postgres role; no app-user table is needed.
grant insert, update on table public.nexus_user_api_connections to authenticated;
