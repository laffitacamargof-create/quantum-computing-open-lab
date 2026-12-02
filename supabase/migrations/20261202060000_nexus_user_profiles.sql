-- Secure non-anonymous Supabase Auth profiles. Legacy local profiles are not rewritten.
create table if not exists public.nexus_user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null,
  role text not null default 'user' check (role = 'user'),
  can_upload boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nexus_user_profiles_username_format
    check (username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$')
);

alter table public.nexus_user_profiles enable row level security;
revoke all on public.nexus_user_profiles from public, anon, authenticated;
grant select on public.nexus_user_profiles to authenticated;
grant update(display_name) on public.nexus_user_profiles to authenticated;

drop policy if exists "Users read own secure profile" on public.nexus_user_profiles;
create policy "Users read own secure profile"
on public.nexus_user_profiles for select to authenticated
using (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
);

drop policy if exists "Users update own secure display name" on public.nexus_user_profiles;
create policy "Users update own secure display name"
on public.nexus_user_profiles for update to authenticated
using (
  user_id = (select auth.uid())
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
)
with check (
  user_id = (select auth.uid())
  and role = 'user'
  and can_upload = false
  and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, true) = false
);

create or replace function public.nexus_create_user_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_display_name text;
begin
  if new.is_anonymous then
    return new;
  end if;

  v_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data->>'username', split_part(coalesce(new.email, ''), '@', 1)),
    '[^a-zA-Z0-9_.-]', '', 'g'
  ));
  if length(v_username) < 3 then
    v_username := 'user-' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  if length(v_username) > 32 then
    v_username := left(v_username, 32);
  end if;

  v_display_name := left(coalesce(nullif(new.raw_user_meta_data->>'name', ''), v_username), 120);

  insert into public.nexus_user_profiles(user_id, username, display_name, role, can_upload)
  values (new.id, v_username, v_display_name, 'user', false)
  on conflict (username) do nothing;

  if not found then
    raise exception 'username_taken';
  end if;
  return new;
end;
$$;

revoke all on function public.nexus_create_user_profile_from_auth() from public, anon, authenticated, service_role;

drop trigger if exists nexus_auth_user_profile_created on auth.users;
create trigger nexus_auth_user_profile_created
after insert on auth.users
for each row execute function public.nexus_create_user_profile_from_auth();
