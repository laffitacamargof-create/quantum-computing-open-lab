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

The native QNexusAi shell loads `integrations/domain-adapters/browser-module-adapter.js` and lazily creates `window.QuOLabNexusDomainOperations` when an action is dispatched. It reuses existing module behavior:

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
- Public Puzzle app/resource discovery and sandboxed Python execution operations.\n- Artifact-backed remote Open Lab circuit and Quantum Notebook CRUD, version checks, Qiskit cell/circuit execution and saved execution receipts.\n- Private App Studio draft testing through the same isolated runtime.\n- Native QNexusAi optional operator planning routed through the authenticated Server Vault session; the operator service key never enters the browser.
- Optional small-operator delegation with tool allowlisting, bounded sequential execution and direct-mode fallback.
- OpenAPI contract, operator adapter contract, security/identity migration plan, tests and CI checks.
- Thirty-two migrations are recorded in active QCOL2 history. All 32 SQL files now match the database's stored migration statements; 15 were applied on 2026-12-02 for agent workspaces, artifacts, OAuth permissions, activity, Vault-backed connectors and private drafts.

## Not production complete

- The current QuOLab browser account flow is local-browser identity; it is not a secure server identity for external OAuth. Hosted ChatGPT/Claude integration still requires server-backed identity and OAuth 2.1 authorization code + PKCE, scopes, client consent, token rotation and revocation.
- MCP/REST exposes artifact-backed remote circuit and Notebook operations, Studio draft testing, Puzzle Python execution and `quolab.runtime.status` / `quolab.runtime.execute_python`. These operations persist in shared workspace artifacts and execute through the isolated runtime; they do not mirror or control a currently open browser tab. The remote runtime host is not yet deployed and `QUOLAB_RUNTIME_URL` is not configured. Real QPU dispatch, Puzzle review/submission/publication workflow and full HTML app preview lifecycle remain incomplete.
- The optional operator planner service and OCI bootstrap are implemented, and the native QNexusAi action loop now requests plans through its authenticated Server Vault session. The OCI host is not provisioned, the service API secrets are not configured, and no small model is connected.
- All 32 applied migrations are present and reconciled with QCOL2. Two additional workflow-security migrations are committed but not applied.
- The deployed endpoint has not yet been proven with a real signed-in external client token. CI now includes an unauthenticated live smoke test and can run authenticated discovery/resource checks when `QUOLAB_MCP_TEST_ACCESS_TOKEN` is configured.
- The remote Open Lab/Notebook artifact operations are implemented but depend on the not-yet-deployed Python/Qiskit runtime. Real QPU jobs and provider-specific execution adapters beyond the current AI connector health checks remain pending. The hosted MCP server does not tunnel into a browser tab.
- External MCP clients can prepare Circuit Researcher links but cannot yet drive an active browser iframe. A verified per-user browser-session bridge is still required for UI-only operations; the legacy browser profile and Server Vault identity remain separate.
- The OAuth consent UI and protected-resource metadata handler are implemented; the MCP Edge Function advertises RFC 9728 metadata and a Bearer challenge. The hosted Supabase OAuth 2.1 server still needs to be enabled in the QCOL2 Dashboard, and client registration, PKCE exchange, refresh/revocation and target-client tests are not complete.

## JavaScript client SDK

`integrations/mcp/client.js` provides REST convenience methods and a modern MCP 2026-07-28 transport client. It accepts a signed-in user's access-token provider; it does not store credentials. OAuth client onboarding uses Supabase Auth's live OIDC/OAuth endpoints; each external client still needs registration and an end-to-end PKCE test.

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

## Quantum Circuit Researcher

The authenticated MCP tools `quolab.circuit_researcher.prepare` (normalized circuit) and `quolab.circuit_researcher.import_code` (raw source snippet) return direct URLs to the visual Quantum Circuit Researcher. REST equivalents are `POST /api/v1/circuit-researcher/prepare` and `POST /api/v1/circuit-researcher/import-code`; the JavaScript SDK exposes `prepareCircuitResearcher(circuit)` and `importCircuitResearcherCode(sourceCode)`. The latter accepts Qiskit, Cirq, PennyLane and Amazon Braket snippets.

The native QNexusAi browser adapter also supports the `circuit-researcher` module with acknowledged `load_circuit`, `import_code`, `set_step`, `play`, `pause` and `get_state` operations. The source parser is restricted to recognized straight-line circuit statements and numeric angle expressions; it does not execute arbitrary code. Open Lab and Notebook can hand off circuits to the researcher; the shell verifies the sending iframe and Return and Save stores a bounded research snapshot locally before returning to the originating tool.

Scientific contract: ideal noiseless unitary evolution, maximum 8 qubits and 150 gates. Measurements are surfaced as warnings; the researcher does not model measurement collapse, noise, classical feed-forward or QPU jobs. Source-code import is performed locally in the Researcher page on Founder CPU with routing disabled; the MCP server only returns a URL and never executes the source.

## Security and release boundaries

- Never expose provider credentials, secret references, passwords, JWTs or session tokens to models or operator context.
- Separate read, write, execute, publish, connector-administration and destructive permissions.
- Publishing, deletion, connector reassignment and paid QPU jobs require explicit user approval.
- Use idempotency keys for non-idempotent jobs before exposing them to external agents.
- Return structured operation status, IDs, safe errors and evidence.
- Same-user agents share artifacts under the user's permissions. Cross-user access requires recipient approval; a proposal alone grants no access.

## Database and deployment status

QCOL2 is the active Supabase project. Fifteen additive migrations were applied on 2026-12-02: private app drafts and activity, connector assignment proposals, scoped draft-link tokens, shared workspaces/artifacts and share workflows, Vault-backed connector secrets, secure user identity, OAuth client permissions, RLS hardening and private RPC wrappers. The repository now contains all 32 applied migration files with SQL exactly compared against `supabase_migrations.schema_migrations`. Two further workflow-security migrations are prepared but not applied; no new database mutation was made during this implementation.

The MCP Edge Function is ACTIVE on QCOL2 at version 18 with `verify_jwt=false` so public protected-resource metadata can be discovered. The function itself validates every protected request with `auth.getUser(token)` and rejects anonymous sessions; the draft-link route requires a hashed, expiring capability. CI checks unauthenticated REST/MCP rejection, OAuth metadata and Bearer challenges. Authenticated discovery/resource checks run when `QUOLAB_MCP_TEST_ACCESS_TOKEN` is configured.

The implementation branch has not been merged to `main`, although its MCP Edge Function source is deployed to QCOL2 version 18. App Studio submissions require a successful test and remain fail-closed until the draft workflow migration is applied and `QUOLAB_APP_DRAFT_WORKFLOW_GUARD=true` is configured. Puzzle moderation is first-party admin-only and remains fail-closed until `QUOLAB_FOUNDER_USER_ID` is configured; the profile trigger migration is defense-in-depth. The whole ecosystem is not production-complete until the OCI runtime/operator host is provisioned, OAuth client registration and PKCE/token exchange are tested with target clients, real authenticated end-to-end tests pass, and QPU/provider-specific dispatch is completed.


## OAuth client capability grants

The OAuth consent page stores a QuOLab-specific capability set for each external OAuth `client_id`: `read`, `write`, `execute`, `connectors`, `share`, and `operator`. The MCP server reads the verified client identity from the Supabase JWT, filters `tools/list`, and rechecks every tool call (including nested operator steps). Read-only clients cannot execute code; connector, sharing, and operator tools can be disabled independently.

First-party QuOLab sessions, which have no OAuth `client_id` claim, retain full account access and can manage grants with `quolab.oauth.clients.list`, `quolab.oauth.clients.set_permissions`, and `quolab.oauth.clients.revoke`. External OAuth clients cannot call these management tools or elevate their own permissions. Revocation blocks further MCP requests even if an access token has not expired.
