create table if not exists private.repo_founder_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table private.repo_founder_sessions enable row level security;
revoke all on table private.repo_founder_sessions from public, anon, authenticated;

create or replace function public.repo_is_founder(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.repo_admin
    where key_hash = public.repo_hash(p_key)
  ) or exists (
    select 1 from private.repo_founder_sessions
    where token_hash = public.repo_hash(p_key)
      and revoked_at is null
      and expires_at > now()
  )
$function$;

create or replace function public.repo_create_founder_session(p_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token text;
begin
  if p_key is null or length(p_key) < 16 or length(p_key) > 512
     or not exists (
       select 1 from public.repo_admin
       where key_hash = public.repo_hash(p_key)
     ) then
    raise exception 'forbidden';
  end if;

  v_token := replace(gen_random_uuid()::text, '-', '') ||
             replace(gen_random_uuid()::text, '-', '');
  insert into private.repo_founder_sessions(token_hash, expires_at)
  values (public.repo_hash(v_token), now() + interval '8 hours');
  return v_token;
end
$function$;

create or replace function public.repo_revoke_founder_session(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_count integer;
begin
  update private.repo_founder_sessions
     set revoked_at = now()
   where token_hash = public.repo_hash(p_token)
     and revoked_at is null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end
$function$;

revoke all on function public.repo_create_founder_session(text) from public;
revoke all on function public.repo_revoke_founder_session(text) from public;
grant execute on function public.repo_create_founder_session(text) to anon, authenticated;
grant execute on function public.repo_revoke_founder_session(text) to anon, authenticated;
