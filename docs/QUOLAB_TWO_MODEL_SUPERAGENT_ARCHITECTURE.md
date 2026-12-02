# QuOLab Nexus — Two-model superagent architecture

Status: architecture specification and repository implementation contract  
Scope: application architecture and GitHub-deliverable code. The MCP Edge Function is deployed directly to QCOL2 from this feature branch; no database migration, account migration or publication/merge to the default branch is authorized by this document.

## 1. Architectural objective

QuOLab Nexus exposes one ecosystem to three independent agent entry points:

1. **QNexusAi (native agent)** — the native QuOLab agent interface.
2. **QuOLab AI API / MCP** — an external-agent interface for ChatGPT, Claude and other compatible clients.
3. **Human interfaces** — Quantum Open Lab, Quantum Notebook, Quantum App Studio, Quantum Puzzle, Projects and Nexus Connectors.

All three entry points use the same domain-operation contracts and the same user-authorized resources. They must not implement separate copies of module behavior.

## 2. Two-model responsibility split

### Small model: operational operator

The small model is optional and replaceable. It is not the scientific or programming reasoner.

Responsibilities:
- understand and normalize the user's operational intent;
- consult the canonical module/tool catalog and current permitted state;
- select tools, validate required parameters and order deterministic operations;
- operate module workflows through domain tools, not by inventing UI clicks;
- monitor operation receipts, errors, progress and resulting state;
- explain how ecosystem modules work using their canonical documentation;
- return structured results and evidence to the large reasoner.

It must not be relied upon to derive physics, mathematics, scientific algorithms, advanced code, or complex application logic. It must not receive provider credentials, raw API keys, session tokens, or permissions broader than the calling user.

### Large model: reasoning and verification

For native QNexusAi, the large model is the AI connector selected by the user in Nexus Connectors. That selection is authoritative and must remain unchanged by operator availability or failure.

For an external client, the external AI (for example ChatGPT or Claude) is the large reasoner. It can call QuOLab tools directly or request operational delegation to the small model.

Responsibilities:
- physics, mathematics, programming, architecture and scientific reasoning;
- generating algorithms, Qiskit code, app logic and explanatory material;
- deciding what outcome is correct;
- reviewing operation evidence and runtime results;
- correcting a plan or generated artifact when evidence shows a failure.

The small model's plan is never proof of correctness. Runtime output is evidence; the large model performs domain-level verification.

## 3. Three independent mechanisms — do not conflate them

| Mechanism | Purpose | Must not do |
|---|---|---|
| QNexusAi | Native user-facing agent and task orchestration | Replace the selected large model with the small model |
| QuOLab AI API / MCP | Let external agents operate the ecosystem directly | Require all external requests to pass through QNexusAi |
| Nexus Connectors / AI Model Connectors | Configure the large model provider used by native QNexusAi | Become the operator service or the external MCP authorization layer |

The existing Nexus Connectors AI selection and routing behavior is a compatibility boundary. This architecture does not silently change it.

## 4. Canonical execution flow

### Native QNexusAi

1. Receive the user's goal.
2. Send the reasoning task to the selected large model.
3. The large model produces domain content or requests a bounded operation.
4. If the optional operator is configured, it receives only the goal, sanitized context and the allowed tool catalog, then returns a structured plan.
5. The trusted host validates the plan against the caller's tool allowlist, schemas, permissions, limits and confirmation policy.
6. The host executes operations sequentially and records receipts.
7. The large model receives the receipts and verifies the result.
8. If the operator is absent, times out, fails, or returns an invalid plan, the large model uses the same domain tools directly.

### External MCP client

1. ChatGPT, Claude or another MCP client authenticates as the QuOLab user and obtains explicit scopes.
2. The external model reasons using its own capabilities.
3. It calls domain tools directly, or calls `quolab.operator.execute` with a restricted allowlist.
4. The QuOLab MCP host validates and executes each permitted step under the authenticated user's identity.
5. Results and artifact identifiers are returned to the external model.
6. The external model verifies the result and may continue with another operation.

QNexusAi is not a mandatory proxy in this flow.

## 5. Operator contract and fallback

The operator service accepts:
- request ID;
- bounded goal text;
- catalog version;
- only the tool definitions allowed for this request;
- canonical module descriptions;
- sanitized and size-limited context;
- calling agent identity.

It returns a plan with a bounded list of steps. Each step contains a tool name, arguments, purpose and expected verification.

The host—not the operator—owns execution. Before executing each step, the host checks:
- tool is in the per-request allowlist;
- arguments match the tool schema and size limits;
- caller has the required scope and resource ownership;
- confirmation is present for consequential actions;
- operation is not a forbidden replay of a completed non-idempotent action.

Execution is sequential by default. A failure stops the plan and returns completed step receipts plus the failing step. Completed steps are not replayed automatically.

Fallback is deterministic:
- operator not configured → direct mode;
- timeout, HTTP error, malformed plan or unauthorized tool → direct mode;
- direct mode means the large model/client continues with the same domain tools;
- fallback must not modify the selected large-model provider or silently switch user configuration.

## 6. Shared domain-operation layer

The MCP endpoint, native agent and human interfaces should converge on the same module operations. The tool catalog is a public contract; adapters implement operations against existing module services. The native shell loads `integrations/domain-adapters/browser-module-adapter.js` and lazily creates `window.QuOLabNexusDomainOperations` on the first domain action. It reuses the inherited QNexusAi module connector and the existing Notebook/Open Lab acknowledged action protocol. The native optional operator is called through the authenticated Server Vault session; the browser never receives the operator service key.

Target operation families:

- **Ecosystem and help:** module descriptions, capabilities, guides, status and operation discovery.
- **Quantum Open Lab:** native browser actions retain their acknowledged circuit editing/run/noise flow. Remote MCP can create/read/update versioned Qiskit circuit artifacts and execute their source through the isolated runtime, persisting execution receipts.
- **Quantum Notebook:** native browser actions retain their acknowledged cell editing/run flow. Remote MCP can create/read/update versioned notebook artifacts with ordered code/Markdown cells, execute selected code cells and persist outputs with optimistic version checks.
- **Quantum App Studio:** create/read/update private drafts, sandbox-test Python source and return direct Studio links. Agent-created drafts remain unpublished unless the user explicitly approves publication through the human-controlled workflow.
- **Quantum Puzzle:** discover public apps, inspect app metadata/source and execute published Python source in the isolated runtime. Review/submission, save/duplicate/evolve and publication workflows remain to be completed where supported.
- **Nexus Connectors:** list connector metadata and resource assignments without exposing credentials; propose changes separately from applying them.
- **Runtime:** submit bounded jobs, inspect progress, cancel where safe, retrieve outputs and evidence. Paid QPU work requires explicit confirmation.
- **Projects and workspace:** search resources and share versioned artifacts across agents under explicit user permissions.

Do not advertise a capability as implemented until its adapter calls a real underlying module operation and tests prove the behavior. Static tool definitions are not proof of a live adapter.

## 7. Shared projects and artifacts

QNexusAi and external agents collaborate through stable workspace and artifact identifiers, not by copying hidden prompt context between agents.

An artifact has:
- owner and workspace;
- type and originating module;
- title and structured payload or controlled storage reference;
- version and status;
- creator/updater agent attribution;
- timestamps and audit history.

Same-user agents may collaborate under the same user identity and permissions. Cross-user sharing requires a proposal and explicit recipient approval. Read and write grants are distinct. A share proposal alone never grants access.

Example: Claude creates a notebook or app artifact; QNexusAi reads it, tests or edits it, stores a new version and returns the artifact ID plus execution report; Claude reads the resulting version and prepares its analysis.

## 8. Connector selection and future quota-aware routing

The primary large-model connector selected in Nexus Connectors remains authoritative.

A future fallback pool may be added as a separate opt-in policy:
- preserve the user's selected primary provider;
- try configured secondary providers sequentially, not in parallel;
- use explicit provider compatibility, quota, cooldown and availability metadata;
- do not silently replace the primary selection;
- never expose connector secrets to either model;
- report which provider actually served a request;
- respect per-provider limits and avoid duplicate billing.

The small operator is not part of this large-model provider pool. It is a separate optional operational service.

## 9. Security boundaries

- User identity must be server-verifiable; browser localStorage roles/passwords are not authentication.
- MCP tools execute with the authenticated user's identity and least-privilege scopes.
- Provider credentials remain in a server-side secret store and never enter model prompts, operator context, tool results or audit details.
- Separate read, write, execute, publish, connector-administration and destructive permissions.
- Publishing, deletion, connector reassignment, paid QPU jobs and other consequential actions require explicit user confirmation.
- Every operation returns structured status, stable error codes, operation IDs and evidence references.
- Use idempotency keys for non-idempotent operations before exposing them to external agents.
- RLS and domain-level ownership checks must both be tested; do not trust a client-supplied owner ID.
- Tool context and telemetry are sanitized, bounded and redacted before model/operator transmission.

## 10. Database and identity dependency boundary

All 32 applied migrations are now present in the repository with SQL content compared against `supabase_migrations.schema_migrations`; the previously missing files and mismatched SQL were restored from the active QCOL2 history. Fifteen of those migrations were applied on 2026-12-02 for private drafts, workspaces, activity, connector proposals, expiring Studio capabilities, shared artifacts, Vault-backed connector secrets, secure user identity and OAuth client permissions. Two additional workflow-security migrations are committed but not applied. RLS is enabled on the new exposed tables; anonymous sessions are denied; connector writes require an active secure profile; privileged Vault and share-decision implementations live in the non-exposed connector_private schema behind SECURITY INVOKER RPC wrappers. Artifact sharing has distinct read, write and execute permissions; read-only shares cannot run code. Existing user accounts and rows were not migrated or rewritten.

The hosted MCP Edge Function is deployed on QCOL2 at version 18. It uses in-function Supabase Auth `getUser(token)` verification and rejects anonymous users. Gateway JWT verification is disabled so the function can publish public OAuth resource metadata; all protected routes still require a verified user token, while the Studio draft-link route requires a hashed, expiring capability token. The version-18 deployment includes remote circuit/notebook, App Studio test/submission, gated Puzzle moderation, native operator-plan and Circuit Researcher prepare/import-code routes. Live checks confirmed metadata returns HTTP 200 and protected REST routes reject anonymous requests with HTTP 401; authenticated end-to-end execution still requires a real signed-in user session.

The OAuth consent UI and MCP protected-resource metadata handler are in the feature branch and the metadata handler is deployed. Supabase OIDC discovery and OAuth authorization/token endpoints are live; client registration, authorization-code/PKCE exchange, refresh and revocation have not passed end-to-end tests. See `docs/QUOLAB_MCP_OAUTH_SETUP.md`.

The remote Python runtime now verifies Supabase users in both FastAPI and Flask entrypoints. MCP/REST adapters expose runtime status and execution operations, but no production runtime host is deployed and `QUOLAB_RUNTIME_URL` is not configured. See `docs/QUOLAB_REMOTE_RUNTIME.md`.

New registrations and email logins use Supabase Auth; the `nexus_handle_new_user` trigger creates secure profiles and users cannot update their own role or account status. The AI gateway accepts active secure users and legacy anonymous sessions, while MCP and remote runtime require active non-anonymous profiles. The legacy local username/password store remains available for backward compatibility, and its historical password records have not been deleted or migrated. Remote MCP and Vault access reject legacy local identities and anonymous Supabase sessions.

No existing user account or connector secret was converted. Secure per-user connector-secret storage is implemented through Supabase Vault and private RPC wrappers. Provider-specific execution adapters beyond the existing AI connector health test remain pending.

## 11. Delivery phases and completion criteria

### Phase A — architecture and repository contract
- Two-model responsibility split and three-mechanism separation documented.
- Native and external execution flows defined.
- Operator schema, allowlist, sequential execution and direct fallback implemented.
- Native browser domain adapter wired into QNexusAi with acknowledged operations and allowlists.
- Shared artifact model, owner/recipient approval and RLS implemented.
- Large-model primary selection compatibility preserved.
- CI and security regression suites are active.

### Phase B — domain adapters
- MCP/REST now exposes authenticated remote Python execution and runtime health operations.
- Quantum Circuit Researcher is a registered first-class module. Native QNexusAi can load circuits, step/play/pause and retrieve state receipts through acknowledged browser operations; external MCP clients can prepare a normalized-circuit link or a safe Qiskit/Cirq/PennyLane/Braket source-import link. Open Lab and Notebook handoffs preserve the source and support Return and Save.
- FastAPI and Flask runtime entrypoints verify Supabase identity and fail closed without a signed-in user.
- Runtime container build and bubblewrap isolation tests pass.
- The actual runtime host is not deployed; set `QUOLAB_RUNTIME_URL` only after host deployment and secret configuration.
- Artifact-backed server-side Open Lab/Notebook operations, App Studio Python draft tests and Puzzle published-Python execution are implemented in the feature branch. They depend on the OCI runtime host, which is not yet provisioned. Circuit Researcher remains an ideal noiseless inspector (8-qubit maximum); unsupported framework constructs beyond the restricted straight-line source parser, remote HTML preview/verification receipts, secure external API execution broker and live QPU dispatch remain pending. App Studio tested-draft submission and first-party Puzzle review/approval code are implemented but fail closed until their workflow migration and founder secrets are configured. External MCP clients can prepare Researcher links but still need a verified per-user browser-session bridge to control live UI-only tools; browser adapters are not substitutes for remote services.

### Phase C — identity and persistence
- All 32 applied database migrations are restored and verified against QCOL2 migration history; two additional hardening migrations remain unapplied pending explicit approval.
- RLS and share-decision ownership/recipient checks implemented.
- Supabase user identity is verified in MCP and remote Python runtime.
- Secure per-user connector-secret storage and the AI models health test are implemented. Broader provider-specific health/execution adapters remain pending.

### Phase D — external-agent production integration
- OAuth consent page and protected-resource metadata source implemented; metadata handler deployed with the MCP function.
- OAuth client registration, S256 PKCE exchange, token refresh/revocation and target-client tests remain pending.
- Native QNexusAi is wired to request optional operator plans through the authenticated Server Vault session. The OCI operator service is packaged but the host is not provisioned, its secrets are not configured, and no small model is connected.
- Authenticated end-to-end tests require a dedicated test-user token stored only as a GitHub Actions secret.

### Release rule

A GitHub branch or pull request is a published source-code proposal, not a production deployment. Do not merge or describe the integration as production-ready until the relevant phases and end-to-end tests pass.


## External OAuth client permissions

External MCP clients are authorized per OAuth `client_id`, not by trusting a generic bearer token. The consent page stores the user's selected QuOLab capabilities in `nexus_oauth_client_permissions`; the Edge Function verifies the client context, filters tool discovery, and checks each tool call and nested operator action. The six capabilities are read, write, execute, connectors, share, and operator. First-party sessions retain full access and can list, update, or revoke external-client grants; external clients cannot alter their own grants.
