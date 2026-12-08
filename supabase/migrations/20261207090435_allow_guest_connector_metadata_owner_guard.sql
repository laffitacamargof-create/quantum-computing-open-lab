-- Allow first-class guest sessions to own their connector metadata.
-- Guests still must present a valid Supabase session and can only write rows whose user_id matches auth.uid().
-- Registered users continue to require an active QuOLab profile.
create or replace function connector_private.require_active_connector_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_is_anonymous boolean := coalesce((auth.jwt()->>'is_anonymous') = 'true', false);
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    raise exception 'connector_owner_session_required' using errcode='42501';
  end if;

  if v_is_anonymous then
    return new;
  end if;

  if not exists (
    select 1
    from public.nexus_user_profiles p
    where p.user_id = new.user_id
      and p.account_status = 'active'
  ) then
    raise exception 'active_user_profile_required' using errcode='42501';
  end if;

  return new;
end;
$function$;
