# QuOLab secure identity and external-agent authorization migration

## Why this is required

The legacy local account store still contains historical username/password records for backward compatibility. New registration and email login use Supabase Auth. The AI gateway can still fall back to an anonymous session when no secure account is connected. The active database's user profile, connector and Vault policies require a non-anonymous authenticated Supabase user.

A remote ChatGPT/Claude connector cannot safely authenticate from a localStorage username/password or an anonymous session. Never trust a user ID, role or password supplied by the browser or by an AI model.

## Recommended migration

Use Supabase Auth as the authoritative account identity, while preserving existing QuOLab local data during a transition period.

1. **Implemented:** secure email/password registration and login backed by Supabase Auth; new registrations no longer write passwords into the legacy `users` config.
2. **Implemented:** username/display name profile synchronization through the server-controlled `nexus_handle_new_user` trigger. Role and account-status fields are not user-updatable.
3. **Implemented as transition:** legacy local accounts remain available for offline/local use, but their identity is not accepted by MCP or the server Vault. Existing legacy password records have not been deleted or rewritten.
4. Pending: a migration wizard to import non-secret profile settings, owned project metadata and supported local artifacts after secure sign-in.
5. **Implemented for new connector saves:** connector metadata and credentials sync directly from the UI to Supabase Vault. Existing local credentials are not uploaded automatically; users must re-enter them.
6. **Implemented:** browser sessions use a separate non-anonymous Supabase Auth access/refresh session in sessionStorage; QNexusAi prefers that token and falls back to its anonymous session only for local/legacy operation.
7. Partial: OAuth consent UI is implemented, but the hosted Supabase OAuth 2.1 server still needs to be enabled and client PKCE, token rotation and revocation tested.
8. **Implemented:** MCP protected-resource metadata and Bearer challenge are deployed. Authorization-server metadata depends on enabling the hosted OAuth server.
9. Pending: end-to-end OAuth tests with ChatGPT and Claude.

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
