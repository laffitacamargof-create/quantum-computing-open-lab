-- Extend the existing Supabase Auth profile model; do not rewrite existing profile rows.
alter table public.nexus_user_profiles
  add column if not exists username text;

create unique index if not exists nexus_user_profiles_username_ci
  on public.nexus_user_profiles (lower(username))
  where username is not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.nexus_user_profiles'::regclass
      and conname = 'nexus_user_profiles_username_format'
  ) then
    alter table public.nexus_user_profiles
      add constraint nexus_user_profiles_username_format
      check (username is null or username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$');
  end if;
end
$$;

-- Users may update their own display preferences, never their role or account status.
revoke update on public.nexus_user_profiles from authenticated;
grant select on public.nexus_user_profiles to authenticated;
grant update(display_name, locale, preferences, username)
  on public.nexus_user_profiles to authenticated;

create or replace function public.nexus_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_display_name text;
  v_locale text;
begin
  if new.is_anonymous then
    return new;
  end if;

  v_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, ''), '@', 1)),
    '[^a-zA-Z0-9_.-]', '', 'g'
  ));
  if length(v_username) < 3 then
    v_username := 'user-' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  v_username := left(v_username, 32);

  if exists (
    select 1 from public.nexus_user_profiles p
    where lower(p.username) = v_username and p.user_id <> new.id
  ) then
    v_username := 'user-' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;

  v_display_name := left(coalesce(
    nullif(new.raw_user_meta_data ->> 'name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    v_username
  ), 120);
  v_locale := coalesce(new.raw_user_meta_data ->> 'locale', 'es');
  if v_locale not in ('es', 'en', 'fr', 'pt', 'de', 'other') then
    v_locale := 'es';
  end if;

  begin
    insert into public.nexus_user_profiles
      (user_id, username, display_name, locale, role, account_status, preferences)
    values
      (new.id, v_username, v_display_name, v_locale, 'user', 'active', '{}'::jsonb)
    on conflict (user_id) do update
      set display_name = excluded.display_name,
          locale = excluded.locale,
          username = coalesce(public.nexus_user_profiles.username, excluded.username),
          updated_at = now();
  exception when unique_violation then
    v_username := 'user-' || substr(replace(new.id::text, '-', ''), 1, 12);
    insert into public.nexus_user_profiles
      (user_id, username, display_name, locale, role, account_status, preferences)
    values
      (new.id, v_username, v_display_name, v_locale, 'user', 'active', '{}'::jsonb)
    on conflict (user_id) do update
      set display_name = excluded.display_name,
          locale = excluded.locale,
          username = coalesce(public.nexus_user_profiles.username, excluded.username),
          updated_at = now();
  end;

  return new;
end;
$$;
