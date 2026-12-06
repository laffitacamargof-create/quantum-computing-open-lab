-- QNexusAi durable operator jobs. Branch-only migration: do not apply to production without review.
-- All job data is private and service-role managed; end users access it only through
-- authenticated MCP endpoints that enforce account status and OAuth grants.

create schema if not exists private;

create table if not exists private.qnexus_operator_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null default 'native',
  request_id text not null check (length(request_id) between 8 and 128),
  protocol_version text not null default '1.0.0' check (protocol_version = '1.0.0'),
  goal_hash text not null check (goal_hash ~ '^[0-9a-f]{64}$'),
  state text not null default 'queued'
    check (state in ('queued','running','completed','partial','failed','cancelled')),
  request_payload jsonb not null default '{}'::jsonb,
  result_payload jsonb,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  available_at timestamptz not null default now(),
  lease_owner text,
  lease_until timestamptz,
  cancel_requested_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, oauth_client_id, request_id),
  check ((state = 'running') = (lease_owner is not null and lease_until is not null))
);

create index if not exists qnexus_operator_jobs_queue_idx
  on private.qnexus_operator_jobs (available_at, created_at)
  where state = 'queued';
create index if not exists qnexus_operator_jobs_lease_idx
  on private.qnexus_operator_jobs (lease_until)
  where state = 'running';
create index if not exists qnexus_operator_jobs_user_idx
  on private.qnexus_operator_jobs (user_id, created_at desc);

create table if not exists private.qnexus_operator_job_steps (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references private.qnexus_operator_jobs(id) on delete cascade,
  step_id text not null check (length(step_id) between 8 and 128),
  ordinal integer not null check (ordinal between 0 and 19),
  tool_name text not null check (tool_name like 'quolab.%'),
  arguments_hash text not null check (arguments_hash ~ '^[0-9a-f]{64}$'),
  state text not null default 'pending'
    check (state in ('pending','running','completed','failed','rejected','skipped')),
  result_payload jsonb,
  evidence jsonb,
  error_code text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, step_id),
  unique (job_id, ordinal)
);
create index if not exists qnexus_operator_job_steps_state_idx
  on private.qnexus_operator_job_steps (job_id, state, ordinal);

create table if not exists private.qnexus_operator_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null default 'native',
  job_id uuid references private.qnexus_operator_jobs(id) on delete set null,
  event_type text not null check (event_type in ('job_enqueued','job_started','job_completed','job_partial','job_failed','job_cancelled','step_completed','step_failed')),
  units integer not null default 1 check (units >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists qnexus_operator_usage_user_idx
  on private.qnexus_operator_usage (user_id, created_at desc);

-- Task-scoped collaboration messages and provenance shared by native and external participants.
create table if not exists private.qnexus_operator_job_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references private.qnexus_operator_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null default 'native',
  participant_type text not null check (participant_type in ('native_qnexusai','external_ai','operator','system')),
  participant_id text not null check (length(participant_id) between 1 and 160),
  message_type text not null check (message_type in ('analysis','review','correction','context','follow_up','progress','evidence')),
  correlation_id text,
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists qnexus_operator_job_events_timeline_idx
  on private.qnexus_operator_job_events (job_id, created_at, id);
create index if not exists qnexus_operator_job_events_owner_idx
  on private.qnexus_operator_job_events (user_id, oauth_client_id, created_at desc);

alter table private.qnexus_operator_job_events enable row level security;
revoke all on private.qnexus_operator_job_events from anon, authenticated;
grant select, insert on private.qnexus_operator_job_events to service_role;

alter table private.qnexus_operator_jobs enable row level security;
alter table private.qnexus_operator_job_steps enable row level security;
alter table private.qnexus_operator_usage enable row level security;

revoke all on schema private from public, anon, authenticated;
revoke all on private.qnexus_operator_jobs, private.qnexus_operator_job_steps, private.qnexus_operator_usage, private.qnexus_operator_job_events from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on private.qnexus_operator_jobs, private.qnexus_operator_job_steps, private.qnexus_operator_usage to service_role;
grant usage, select on sequence private.qnexus_operator_usage_id_seq to service_role;

-- A worker atomically claims the oldest available job. Expired leases are returned to
-- the queue only while retry budget remains; exhausted leases become failed.
create or replace function private.qnexus_claim_operator_job(p_worker_id text, p_lease_seconds integer default 60)
returns setof private.qnexus_operator_jobs
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_worker_id is null or length(p_worker_id) < 8 or length(p_worker_id) > 128
     or p_lease_seconds < 15 or p_lease_seconds > 600 then
    raise exception 'invalid_worker_lease';
  end if;

  update private.qnexus_operator_jobs
     set state = case when attempts >= max_attempts then 'failed' else 'queued' end,
         lease_owner = null, lease_until = null,
         error_code = case when attempts >= max_attempts then 'lease_expired_retry_exhausted' else error_code end,
         updated_at = now(),
         completed_at = case when attempts >= max_attempts then now() else null end
   where state = 'running' and lease_until < now();

  return query
  with candidate as (
    select id from private.qnexus_operator_jobs
     where state = 'queued' and available_at <= now()
       and cancel_requested_at is null and attempts < max_attempts
     order by available_at, created_at
     for update skip locked
     limit 1
  )
  update private.qnexus_operator_jobs j
     set state = 'running', lease_owner = p_worker_id,
         lease_until = now() + make_interval(secs => p_lease_seconds),
         attempts = attempts + 1, updated_at = now()
    from candidate c
   where j.id = c.id
  returning j.*;
end;
$$;

create or replace function private.qnexus_renew_operator_job_lease(
  p_job_id uuid,p_worker_id text,p_lease_seconds integer default 180
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_worker_id is null or length(p_worker_id) < 8 or length(p_worker_id) > 160
     or p_lease_seconds < 15 or p_lease_seconds > 600 then
    raise exception 'invalid_worker_lease';
  end if;
  update private.qnexus_operator_jobs
     set lease_until=now()+make_interval(secs=>p_lease_seconds),updated_at=now()
   where id=p_job_id and state='running' and lease_owner=p_worker_id
     and cancel_requested_at is null and lease_until>now();
  get diagnostics v_count=row_count;
  return v_count=1;
end;
$$;

create or replace function private.qnexus_finish_operator_job(
  p_job_id uuid, p_worker_id text, p_state text,
  p_result jsonb default null, p_error_code text default null
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_state not in ('completed','partial','failed','cancelled') then
    raise exception 'invalid_terminal_state';
  end if;
  update private.qnexus_operator_jobs
     set state = p_state, result_payload = p_result,
         error_code = left(p_error_code, 160),
         lease_owner = null, lease_until = null,
         updated_at = now(), completed_at = now()
   where id = p_job_id and state = 'running' and lease_owner = p_worker_id;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke all on function private.qnexus_claim_operator_job(text, integer) from public, anon, authenticated;
revoke all on function private.qnexus_finish_operator_job(uuid, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function private.qnexus_renew_operator_job_lease(uuid,text,integer) from public, anon, authenticated;
grant execute on function private.qnexus_claim_operator_job(text, integer) to service_role;
grant execute on function private.qnexus_finish_operator_job(uuid, text, text, jsonb, text) to service_role;
grant execute on function private.qnexus_renew_operator_job_lease(uuid,text,integer) to service_role;


create or replace function private.qnexus_start_operator_step(
  p_job_id uuid, p_step_id text, p_ordinal integer, p_tool_name text, p_arguments_hash text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_ordinal < 0 or p_ordinal > 19 or p_tool_name not like 'quolab.%'
     or p_arguments_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_operator_step';
  end if;
  insert into private.qnexus_operator_job_steps(job_id, step_id, ordinal, tool_name, arguments_hash, state, started_at)
  select p_job_id, p_step_id, p_ordinal, p_tool_name, p_arguments_hash, 'running', now()
   where exists (select 1 from private.qnexus_operator_jobs where id = p_job_id and state = 'running')
  on conflict (job_id, step_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

create or replace function private.qnexus_finish_operator_step(
  p_job_id uuid, p_step_id text, p_state text,
  p_result jsonb default null, p_evidence jsonb default null, p_error_code text default null
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_state not in ('completed','failed','rejected','skipped') then
    raise exception 'invalid_operator_step_state';
  end if;
  update private.qnexus_operator_job_steps
     set state = p_state, result_payload = p_result, evidence = p_evidence,
         error_code = left(p_error_code, 160), completed_at = now()
   where job_id = p_job_id and step_id = p_step_id and state = 'running';
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

create or replace function private.qnexus_request_operator_cancel(p_job_id uuid, p_user_id uuid, p_oauth_client_id text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  update private.qnexus_operator_jobs
     set cancel_requested_at = coalesce(cancel_requested_at, now()),
         state = case when state = 'queued' then 'cancelled' else state end,
         completed_at = case when state = 'queued' then now() else completed_at end,
         updated_at = now()
   where id = p_job_id and user_id = p_user_id and oauth_client_id = left(p_oauth_client_id,128) and state in ('queued','running');
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke all on function private.qnexus_start_operator_step(uuid, text, integer, text, text) from public, anon, authenticated;
revoke all on function private.qnexus_finish_operator_step(uuid, text, text, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function private.qnexus_request_operator_cancel(uuid, uuid, text) from public, anon, authenticated;
grant execute on function private.qnexus_start_operator_step(uuid, text, integer, text, text) to service_role;
grant execute on function private.qnexus_finish_operator_step(uuid, text, text, jsonb, jsonb, text) to service_role;
grant execute on function private.qnexus_request_operator_cancel(uuid, uuid, text) to service_role;


-- Public RPC wrappers are service-role-only so Edge Functions can use PostgREST
-- without exposing the private schema to browser or OAuth clients.
create or replace function public.qnexus_operator_enqueue(
  p_user_id uuid, p_oauth_client_id text, p_request_id text,
  p_goal_hash text, p_request_payload jsonb
) returns table(job_id uuid, job_state text, stored_goal_hash text, result_payload jsonb, was_created boolean)
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_id uuid; v_created boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  insert into private.qnexus_operator_jobs(user_id, oauth_client_id, request_id, goal_hash, request_payload)
  values (p_user_id, left(p_oauth_client_id,128), p_request_id, p_goal_hash, coalesce(p_request_payload,'{}'::jsonb))
  on conflict (user_id, oauth_client_id, request_id) do nothing
  returning id into v_id;
  v_created := v_id is not null;
  if v_id is null then
    select j.id into v_id from private.qnexus_operator_jobs j
     where j.user_id=p_user_id and j.oauth_client_id=left(p_oauth_client_id,128) and j.request_id=p_request_id;
  end if;
  return query select j.id,j.state,j.goal_hash,j.result_payload,v_created
    from private.qnexus_operator_jobs j where j.id=v_id;
end;
$$;

create or replace function public.qnexus_operator_start_job(p_job_id uuid, p_worker_id text, p_lease_seconds integer default 120)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  update private.qnexus_operator_jobs
     set state='running', lease_owner=p_worker_id,
         lease_until=now()+make_interval(secs=>p_lease_seconds),
         attempts=attempts+1, updated_at=now()
   where id=p_job_id and state='queued' and attempts<max_attempts;
  get diagnostics v_count=row_count;
  return v_count=1;
end;
$$;

create or replace function public.qnexus_operator_renew_job_lease(p_job_id uuid,p_worker_id text,p_lease_seconds integer default 180)
returns boolean
language sql
security definer
set search_path = pg_catalog, private
as $$ select private.qnexus_renew_operator_job_lease(p_job_id,p_worker_id,p_lease_seconds); $$;

create or replace function public.qnexus_operator_start_step(
  p_job_id uuid,p_step_id text,p_ordinal integer,p_tool_name text,p_arguments_hash text
) returns boolean
language sql
security definer
set search_path = pg_catalog, private
as $$ select private.qnexus_start_operator_step(p_job_id,p_step_id,p_ordinal,p_tool_name,p_arguments_hash); $$;

create or replace function public.qnexus_operator_finish_step(
  p_job_id uuid,p_step_id text,p_state text,p_result jsonb default null,
  p_evidence jsonb default null,p_error_code text default null
) returns boolean
language sql
security definer
set search_path = pg_catalog, private
as $$ select private.qnexus_finish_operator_step(p_job_id,p_step_id,p_state,p_result,p_evidence,p_error_code); $$;

create or replace function public.qnexus_operator_finish_job(
  p_job_id uuid,p_worker_id text,p_state text,p_result jsonb default null,p_error_code text default null
) returns boolean
language sql
security definer
set search_path = pg_catalog, private
as $$ select private.qnexus_finish_operator_job(p_job_id,p_worker_id,p_state,p_result,p_error_code); $$;

revoke all on function public.qnexus_operator_enqueue(uuid,text,text,text,jsonb) from public, anon, authenticated;
revoke all on function public.qnexus_operator_start_job(uuid,text,integer) from public, anon, authenticated;
revoke all on function public.qnexus_operator_start_step(uuid,text,integer,text,text) from public, anon, authenticated;
revoke all on function public.qnexus_operator_renew_job_lease(uuid,text,integer) from public, anon, authenticated;
revoke all on function public.qnexus_operator_finish_step(uuid,text,text,jsonb,jsonb,text) from public, anon, authenticated;
revoke all on function public.qnexus_operator_finish_job(uuid,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.qnexus_operator_enqueue(uuid,text,text,text,jsonb) to service_role;
grant execute on function public.qnexus_operator_start_job(uuid,text,integer) to service_role;
grant execute on function public.qnexus_operator_start_step(uuid,text,integer,text,text) to service_role;
grant execute on function public.qnexus_operator_renew_job_lease(uuid,text,integer) to service_role;
grant execute on function public.qnexus_operator_finish_step(uuid,text,text,jsonb,jsonb,text) to service_role;
grant execute on function public.qnexus_operator_finish_job(uuid,text,text,jsonb,text) to service_role;


create or replace function public.qnexus_operator_record_usage(
  p_user_id uuid,p_oauth_client_id text,p_job_id uuid,p_event_type text,p_units integer default 1,p_metadata jsonb default '{}'::jsonb
) returns bigint
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_id bigint;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  insert into private.qnexus_operator_usage(user_id,oauth_client_id,job_id,event_type,units,metadata)
  values(p_user_id,left(p_oauth_client_id,128),p_job_id,p_event_type,p_units,coalesce(p_metadata,'{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.qnexus_operator_record_usage(uuid,text,uuid,text,integer,jsonb) from public, anon, authenticated;
grant execute on function public.qnexus_operator_record_usage(uuid,text,uuid,text,integer,jsonb) to service_role;


create or replace function public.qnexus_operator_get_job(
  p_job_id uuid,p_user_id uuid,p_oauth_client_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_result jsonb;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'job',to_jsonb(j),
    'steps',coalesce((
      select jsonb_agg(to_jsonb(s) order by s.ordinal)
        from private.qnexus_operator_job_steps s where s.job_id=j.id
    ),'[]'::jsonb),
    'events',coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at,e.id)
        from (
          select * from private.qnexus_operator_job_events
           where job_id=j.id order by created_at desc,id desc limit 50
        ) e
    ),'[]'::jsonb)
  )
  into v_result
  from private.qnexus_operator_jobs j
  where j.id=p_job_id and j.user_id=p_user_id and j.oauth_client_id=left(p_oauth_client_id,128);
  return v_result;
end;
$$;

create or replace function public.qnexus_operator_add_event(
  p_job_id uuid,p_user_id uuid,p_oauth_client_id text,p_participant_type text,
  p_participant_id text,p_message_type text,p_correlation_id text,p_content jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare v_event jsonb;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_participant_type not in ('native_qnexusai','external_ai','operator','system')
     or p_message_type not in ('analysis','review','correction','context','follow_up','progress','evidence')
     or p_participant_id is null or length(p_participant_id) < 1 or length(p_participant_id) > 160
     or p_correlation_id is not null and length(p_correlation_id) > 128 then
    raise exception 'invalid_operator_event';
  end if;
  insert into private.qnexus_operator_job_events(
    job_id,user_id,oauth_client_id,participant_type,participant_id,message_type,correlation_id,content
  )
  select j.id,j.user_id,j.oauth_client_id,p_participant_type,p_participant_id,p_message_type,p_correlation_id,coalesce(p_content,'{}'::jsonb)
    from private.qnexus_operator_jobs j
   where j.id=p_job_id and j.user_id=p_user_id and j.oauth_client_id=left(p_oauth_client_id,128)
  returning jsonb_build_object('id',id,'job_id',job_id,'participant_type',participant_type,'participant_id',participant_id,'message_type',message_type,'correlation_id',correlation_id,'content',content,'created_at',created_at) into v_event;
  return v_event;
end;
$$;
revoke all on function public.qnexus_operator_add_event(uuid,uuid,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.qnexus_operator_add_event(uuid,uuid,text,text,text,text,text,jsonb) to service_role;

create or replace function public.qnexus_operator_cancel_job(p_job_id uuid,p_user_id uuid,p_oauth_client_id text)
returns boolean
language sql
security definer
set search_path = pg_catalog, private
as $$ select private.qnexus_request_operator_cancel(p_job_id,p_user_id,p_oauth_client_id); $$;

revoke all on function public.qnexus_operator_get_job(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.qnexus_operator_cancel_job(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.qnexus_operator_get_job(uuid,uuid,text) to service_role;
grant execute on function public.qnexus_operator_cancel_job(uuid,uuid,text) to service_role;

comment on table private.qnexus_operator_jobs is 'Private durable QNexusAi operator queue; only authenticated service workers may access it.';
comment on table private.qnexus_operator_job_steps is 'Per-step idempotency and evidence records for QNexusAi operator jobs.';
comment on table private.qnexus_operator_usage is 'Private per-user operator usage ledger for durable quotas and audit.';

comment on table private.qnexus_operator_job_events is 'Private task-scoped collaboration messages and provenance shared by native and external AI participants.';
