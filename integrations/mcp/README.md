# QuOLab Nexus agent architecture and MCP

This branch is an additive architecture and implementation proposal. It does not replace QNexusAi, Nexus Connectors, Quantum Notebook, Quantum Open Lab, Quantum App Studio or Quantum Puzzle.

**Canonical architecture:** [QUOLAB_TWO_MODEL_SUPERAGENT_ARCHITECTURE.md](../../docs/QUOLAB_TWO_MODEL_SUPERAGENT_ARCHITECTURE.md)

## Three independent mechanisms

1. **QNexusAi:** native QuOLab agent. Its large reasoning model remains the AI connector selected in Nexus Connectors.
2. **QuOLab AI API / MCP:** allows external agents such as ChatGPT and Claude to operate QuOLab directly; QNexusAi is not a mandatory proxy.
3. **Nexus Connectors:** configures the large-model provider used by native QNexusAi. It is not the small operator or MCP authorization server.

## Two-model contract

- The large model performs physics, mathematics, programming, algorithm design and domain-level verification.
- The optional small model is an operational operator: intent normalization, tool discovery, parameter selection, bounded operation planning, state monitoring and evidence collection.
- The small operator is replaceable and must not become a reasoning dependency.
- The trusted host validates and executes operator plans. It never trusts a model-proposed tool or permission without checking it.
- If the operator is absent, times out, fails or returns an invalid plan, the large model/client continues directly with the same tools. The selected large-model provider is not silently changed.
- The same workspace and artifact IDs are designed for collaboration between native and external agents.

## Native browser module adapter

The native QNexusAi shell now loads `integrations/domain-adapters/browser-module-adapter.js` after its existing `QuOLabNexusAgent` connector. It exposes `window.QuOLabNexusDomainOperations` and reuses existing module behavior:

- Notebook and Open Lab commands use their existing acknowledged `OPENQ_AI_*` message protocol.
- Puzzle, nested App Studio, Projects, Nexus Connectors and Help use the existing guarded UI connector.
- Calls are schema-limited, sequential, stop on the first failed step and return operation receipts.

This is a browser-native adapter. It does not provide a remote MCP tunnel into an arbitrary user's open browser tab.

## Implemented in this branch

- Stateless MCP/JSON-RPC endpoint with modern protocol discovery and legacy protocol compatibility.
- REST facade using the same operation dispatcher.
- Private Quantum App Studio draft operations and short-lived scoped Studio edit links.
- Workspace/artifact operations and explicit cross-user share proposals.
- Agent activity records.
- Connector/resource metadata listing and staged assignment proposals; proposals do not alter live routing.
- Public Puzzle app/resource discovery operations.
- Optional small-operator delegation with tool allowlisting, bounded sequential execution and direct-mode fallback.
- OpenAPI contract, operator adapter contract, security/identity migration plan, tests and CI checks.
- Eleven additive migrations covering workspaces, artifacts, activity, connector proposals, scoped draft links, RLS hardening, Vault-backed connector secrets and secure Supabase user profiles have been applied to QCOL2 on 2026-12-02; the active migration history and resulting schema were queried after application.

## Not production complete

- The current QuOLab browser account flow is local-browser identity; it is not a secure server identity for external OAuth. Hosted ChatGPT/Claude integration still requires server-backed identity and OAuth 2.1 authorization code + PKCE, scopes, client consent, token rotation and revocation.
- MCP/REST now exposes `quolab.runtime.status` and `quolab.runtime.execute_python`, forwarding the authenticated user token to the isolated Python runtime. The remote runtime host is not yet deployed and `QUOLAB_RUNTIME_URL` is not configured. The module-specific Notebook/Open Lab server adapters, Studio runtime lifecycle, Puzzle execution/submission lifecycle and QPU dispatch are not complete. A catalog entry or static tool schema is not proof that a module operation is implemented.
- The optional operator service is not deployed, and the adapter is not yet wired into the live native QNexusAi action loop.
- The four new migrations are now recorded in the active QCOL2 migration history; the older baseline history was left untouched.
- The deployed endpoint has not yet been proven with a real signed-in external client token. CI now includes an unauthenticated live smoke test and can run authenticated discovery/resource checks when `QUOLAB_MCP_TEST_ACCESS_TOKEN` is configured.
- Hosted remote execution for Open Lab/Notebook, Python/Qiskit runtime dispatch, real QPU jobs and provider-specific connector health tests are not yet implemented. The current hosted MCP server does not tunnel into a browser tab.
- The OAuth consent UI and protected-resource metadata handler are implemented; the MCP Edge Function advertises RFC 9728 metadata and a Bearer challenge. The hosted Supabase OAuth 2.1 server still needs to be enabled in the QCOL2 Dashboard, and client registration, PKCE exchange, refresh/revocation and target-client tests are not complete.

## JavaScript client SDK

`integrations/mcp/client.js` provides REST convenience methods and a modern MCP 2026-07-28 transport client. It accepts a signed-in user's access-token provider; it does not store credentials. OAuth client onboarding is provided by Supabase Auth after the hosted OAuth server is enabled.

Example:

```js
const quolab = QuOLabNexusMCPClient.create({
  baseUrl: "https://YOUR_PROJECT.supabase.co/functions/v1/quolab-nexus-mcp",
  accessToken: () => supabase.auth.getSession().then(({ data }) => data.session?.access_token)
});

const catalog = await quolab.discover();
const tools = await quolab.listTools();
const draft = await quolab.createAppDraft({
  name: "My quantum app",
  description: "Private draft",
  python_code: "# Python backend",
  html_code: "<main>My app</main>"
});
const editor = await quolab.appStudioUrl(draft.id);
```

Do not put a service-role key or provider API key in this client. The token must belong to the signed-in user. Do not automatically retry a timed-out non-idempotent operation.

## Security and release boundaries

- Never expose provider credentials, secret references, passwords, JWTs or session tokens to models or operator context.
- Separate read, write, execute, publish, connector-administration and destructive permissions.
- Publishing, deletion, connector reassignment and paid QPU jobs require explicit user approval.
- Use idempotency keys for non-idempotent jobs before exposing them to external agents.
- Return structured operation status, IDs, safe errors and evidence.
- Same-user agents share artifacts under the user's permissions. Cross-user access requires recipient approval; a proposal alone grants no access.

## Database and deployment status

QCOL2 is the active Supabase project. Five additive migrations were applied on 2026-12-02: private app drafts and activity, connector assignment proposals, scoped draft-link tokens, shared workspaces/artifacts and share workflows, then anonymous-session RLS hardening and the shared-artifact correlation fix. Migration history, table existence, RLS state and RPC grants were queried after application. No existing user data or accounts were rewritten.

The MCP Edge Function is ACTIVE on QCOL2 at version 10 with `verify_jwt=false` so public protected-resource metadata can be discovered. The function itself validates every protected request with `auth.getUser(token)` and rejects anonymous sessions; the draft-link route requires a hashed, expiring capability. CI checks unauthenticated REST/MCP rejection, OAuth metadata and Bearer challenges. Authenticated discovery/resource checks run when `QUOLAB_MCP_TEST_ACCESS_TOKEN` is configured.

The PR remains a draft and is not merged to `main`. The whole ecosystem is not production-complete until the runtime host is deployed, module-specific remote adapters and provider-specific dispatch are implemented, Supabase OAuth 2.1 is enabled and tested with target clients, the operator service is deployed if desired, and authenticated end-to-end tests pass.
