# QuOLab Nexus — OAuth 2.1 for external AI agents

## Target design
Use Supabase Auth's hosted OAuth 2.1 / OpenID Connect server as the authorization server. Do not implement a second password store or a custom token issuer.

- Authorization server issuer: `https://rtkcfbnoqbivylejhspv.supabase.co/auth/v1`
- OAuth discovery: `https://rtkcfbnoqbivylejhspv.supabase.co/.well-known/oauth-authorization-server/auth/v1`
- MCP resource: `https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp`
- Resource metadata: `<MCP resource>/.well-known/oauth-protected-resource`
- Consent UI source: `oauth/consent.html`
- Consent page uses the existing public Supabase configuration and the current signed-in QuOLab session. It displays client name, redirect URI and requested scopes, then explicitly calls Supabase `approveAuthorization` or `denyAuthorization`. It never stores OAuth client secrets.

## User identity requirement
The legacy QuOLab local username/password profile and the separate founder session are not Supabase Auth identities. External MCP, connector Vault and OAuth consent require a non-anonymous Supabase Auth user. The Nexus Connectors page now has a **Server Vault** sign-in/register dialog that creates or signs into this secure account using email/password; it stores the session separately from QNexusAi’s anonymous session. If email confirmation is enabled, verify the email before signing in. The OAuth consent page uses this same session-storage key and same-tab flow.

## Required production setup
The OAuth server is a Supabase Auth feature that must be enabled in the QCOL2 project dashboard. A repository commit cannot enable this hosted Auth feature by itself.

1. In Supabase Dashboard for project `rtkcfbnoqbivylejhspv`, open Authentication → OAuth Server and enable OAuth 2.1.
2. Set the authorization path to `/quantum-computing-open-lab/oauth/consent.html` when the Auth Site URL is `https://laffitacamargof-create.github.io`. If the canonical Site URL changes, update this path to the actual deployed consent page.
3. Enable dynamic client registration only if the intended MCP clients need it. Keep the user-consent screen mandatory and monitor registered clients. Otherwise pre-register clients explicitly.
4. Deploy the GitHub Pages build containing `oauth/consent.html` and confirm that its URL loads over HTTPS.
5. Verify the authorization-server discovery document and protected-resource metadata from a clean client before registering ChatGPT, Claude or another MCP client.
6. Register any confidential client only in the provider's secure client registry. Never commit a client secret or paste it into chat.
7. Test a new user consent, denial, token exchange, refresh, expired token, and revoked client. Verify each token still resolves to a non-anonymous Supabase user and that all RLS ownership rules apply.

## Security and compatibility
- OAuth authorization code flow with PKCE is the required external-agent flow. Do not enable implicit or password grants.
- OAuth clients authenticate as the signed-in QuOLab user. MCP operations still execute through the user's RLS-bound database client and domain ownership checks.
- A user must approve the requesting client. A consent decision is not a global grant to other clients.
- The Edge Function must publish RFC 9728 protected-resource metadata and include its URL in the Bearer challenge. The metadata points to the Supabase Auth issuer.
- The MCP function's handler validates the access token with `auth.getUser(token)` and rejects anonymous users. If Supabase gateway JWT verification is disabled to allow unauthenticated metadata discovery, this in-function authentication must remain mandatory for every protected operation. Do not deploy such a change without the matching live unauthenticated and authenticated smoke tests.
- Current OAuth feature availability and project settings must be checked in the live QCOL2 dashboard; this repository cannot infer that the hosted feature is enabled.
- Supabase's OAuth server is currently documented as Public Beta. Treat it as an explicit integration dependency and retest when Supabase changes its API.

## Current status
Consent UI and MCP protected-resource metadata are implemented in the feature branch. The metadata-aware MCP handler is deployed on QCOL2 (currently version 17); it exposes the public metadata route while verifying every protected request with `auth.getUser(token)` and rejecting anonymous users. The latest remote-domain and native operator-plan source changes are included in deployed version 17. Supabase OIDC discovery and OAuth authorization/token endpoints are publicly reachable. The GitHub Pages consent page is not yet in the default-branch release, and client registration, S256 PKCE exchange, refresh and revocation have not passed end-to-end tests. Therefore OAuth integration is not yet production-complete.
