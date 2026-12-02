# QuOLab secure identity and external-agent authorization migration

## Why this is required

The existing web login stores user records and passwords in browser localStorage. The AI gateway's current Supabase session is anonymous. The active database's user profile and connector policies require a non-anonymous authenticated Supabase user.

A remote ChatGPT/Claude connector cannot safely authenticate from a localStorage username/password or an anonymous session. Never trust a user ID, role or password supplied by the browser or by an AI model.

## Recommended migration

Use Supabase Auth as the authoritative account identity, while preserving existing QuOLab local data during a transition period.

1. Add secure email/password registration and login backed by Supabase Auth.
2. Store username/display name in auth user metadata and synchronize the public profile through a server-controlled trigger.
3. Keep legacy local accounts temporarily available for local/offline use, but do not grant them remote API access.
4. Add a migration wizard that imports non-secret profile settings, owned project metadata and supported local artifacts after the user signs into the new account.
5. Do not upload local passwords. Do not upload local API keys. Ask the user to re-enter provider credentials into a server-side encrypted vault.
6. Link browser sessions to Supabase Auth access/refresh sessions using secure storage and refresh rotation.
7. Add OAuth 2.1 authorization code + PKCE for MCP clients, with user login, explicit consent, RFC 9207 issuer binding, per-client grants, scope selection, token rotation and revocation.
8. Publish protected-resource and authorization-server metadata for the MCP endpoint.
9. Test the OAuth flow independently with ChatGPT and Claude before enabling production connector instructions.

## OAuth scopes

Suggested least-privilege scopes:
- quolab:ecosystem:read
- quolab:resources:read
- quolab:connectors:read
- quolab:connectors:propose
- quolab:workspace:read
- quolab:workspace:write
- quolab:apps:read
- quolab:apps:write
- quolab:notebook:write
- quolab:runtime:execute
- quolab:apps:publish (not granted by default; separate user confirmation)

The initial MCP tools should request only read, app-draft write and workspace scopes. Publishing, deletion, paid QPU execution and live connector reassignment remain separate high-impact permissions.

## Migration safety

- Preserve the legacy local account store during rollout; do not bulk-delete or overwrite it.
- Do not claim an old local account has been securely linked based only on its username or localStorage state.
- Require the user to authenticate to the new Supabase Auth account before associating cloud artifacts.
- Provide export/import for local Studio projects so users do not lose them.
- Keep provider secrets out of browser localStorage, URLs, logs, prompts and model context.
- Reconcile the active Supabase migration history with repository SQL before deploying the new workspace migrations.

## Exit criteria

- Existing users can create or link a server-backed account without losing local projects.
- MCP clients complete OAuth authorization code + PKCE and can refresh/revoke tokens.
- Every request resolves to a server-verified user ID and scopes.
- RLS tests prove cross-user isolation for drafts, workspaces, connectors and artifacts.
- ChatGPT and Claude both pass end-to-end read/write tests with the same account.
