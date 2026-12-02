-- Prevent authenticated users from changing their own privileged Nexus profile fields.
-- The row-level policy intentionally permits users to edit profile preferences;
-- this trigger protects role and account_status from self-promotion or self-unlock.
create or replace function public.nexus_guard_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if new.role is distinct from old.role then
      raise exception 'nexus_profile_role_change_requires_service_role'
        using errcode = '42501';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'nexus_profile_status_change_requires_service_role'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists nexus_guard_profile_privileged_fields
  on public.nexus_user_profiles;

create trigger nexus_guard_profile_privileged_fields
before update on public.nexus_user_profiles
for each row
execute function public.nexus_guard_profile_privileged_fields();

revoke all on function public.nexus_guard_profile_privileged_fields()
  from public, anon, authenticated;
grant execute on function public.nexus_guard_profile_privileged_fields()
  to service_role;
