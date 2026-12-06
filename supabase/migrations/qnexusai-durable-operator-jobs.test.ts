const migration = await Deno.readTextFile(new URL("./20261206090000_qnexusai_durable_operator_jobs.sql", import.meta.url));

Deno.test("operator migration has balanced PostgreSQL dollar-quoted function bodies", () => {
  const openers = migration.match(/as \$\$/g) ?? [];
  const closers = migration.match(/\$\$;/g) ?? [];
  if (openers.length === 0 || openers.length !== closers.length) {
    throw new Error(`unbalanced function delimiters: ${openers.length} openers, ${closers.length} closers`);
  }
  if (/as \$(?!\$)/.test(migration)) throw new Error("invalid single-dollar function delimiter remains");
});

Deno.test("all private operator tables enable RLS and deny browser roles", () => {
  for (const table of ["qnexus_operator_jobs", "qnexus_operator_job_steps", "qnexus_operator_usage", "qnexus_operator_job_events"]) {
    if (!migration.includes(`alter table private.${table} enable row level security;`)) {
      throw new Error(`RLS missing for ${table}`);
    }
  }
  if (!migration.includes("revoke all on private.qnexus_operator_jobs, private.qnexus_operator_job_steps, private.qnexus_operator_usage, private.qnexus_operator_job_events from public, anon, authenticated;")) {
    throw new Error("operator table access was not revoked from browser roles");
  }
  if (migration.includes("revoke all on schema private")) {
    throw new Error("migration must not revoke pre-existing private-schema RPC access");
  }
});

Deno.test("task event and cancellation RPCs are ownership-scoped and service-role-only", () => {
  for (const fragment of [
    "where id = p_job_id and user_id = p_user_id and oauth_client_id = left(p_oauth_client_id,128)",
    "where j.id=p_job_id and j.user_id=p_user_id and j.oauth_client_id=left(p_oauth_client_id,128)",
    "revoke all on function public.qnexus_operator_add_event(uuid,uuid,text,text,text,text,text,jsonb) from public, anon, authenticated;",
    "grant execute on function public.qnexus_operator_add_event(uuid,uuid,text,text,text,text,text,jsonb) to service_role;",
    "revoke all on function public.qnexus_operator_renew_job_lease(uuid,text,integer) from public, anon, authenticated;",
    "grant execute on function public.qnexus_operator_renew_job_lease(uuid,text,integer) to service_role;",
  ]) if (!migration.includes(fragment)) throw new Error(`required authorization clause missing: ${fragment}`);
});
