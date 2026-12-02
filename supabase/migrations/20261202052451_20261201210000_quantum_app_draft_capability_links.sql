-- Short-lived, per-draft editor capability links.
-- Raw tokens are never stored; only SHA-256 hashes are persisted in the private schema.
create table if not exists private.quantum_app_draft_link_tokens (
 token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
 owner_id uuid not null references auth.users(id) on delete cascade,
 draft_id uuid not null references public.quantum_app_drafts(id) on delete cascade,
 scopes text[] not null default array['read','update']::text[],
 expires_at timestamptz not null,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 last_used_at timestamptz,
 check (scopes <@ array['read','update']::text[])
);
create index if not exists quantum_app_draft_links_owner_idx on private.quantum_app_draft_link_tokens(owner_id,draft_id,expires_at desc);
alter table private.quantum_app_draft_link_tokens enable row level security;
revoke all on table private.quantum_app_draft_link_tokens from public, anon, authenticated;
grant all on table private.quantum_app_draft_link_tokens to service_role;
