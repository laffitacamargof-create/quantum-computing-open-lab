# QuOLab Nexus — Two-model superagent architecture

Status: architecture specification and repository implementation contract  
Scope: application architecture and GitHub-deliverable code only. This document does not authorize database changes, production migrations, account migration, deployment, or publication to the default branch.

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

The MCP endpoint, native agent and human interfaces should converge on the same module operations. The tool catalog is a public contract; adapters implement operations against existing module services. The native browser adapter now reuses the inherited QNexusAi module connector and the existing Notebook/Open Lab acknowledged action protocol. It is loaded after `QuOLabNexusAgent` and exposed as `window.QuOLabNexusDomainOperations`.

Target operation families:

- **Ecosystem and help:** module descriptions, capabilities, guides, status and operation discovery.
- **Quantum Open Lab:** create/read/update circuit state, compile, run, inspect measurements, noise and visualization results.
- **Quantum Notebook:** create/read/update cells, Markdown/LaTeX, hidden Qiskit source, execute selected cells, retrieve outputs and save state.
- **Quantum App Studio:** create/read/update private drafts, preview/test, return direct Studio links. Agent-created drafts remain unpublished unless the user explicitly approves publication through the human-controlled workflow.
- **Quantum Puzzle:** discover public apps, inspect app metadata/source, run permitted apps, save/duplicate/evolve where supported, submit for review and publish only through explicit approval.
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

This architecture can be documented and reviewed in GitHub without applying any database changes.

The current repository branch contains proposed SQL migrations for private drafts, workspaces, artifact sharing, activity and connector-assignment proposals. They are source files only until deliberately reconciled with the active Supabase migration history and applied by an authorized operator.

The current browser account flow is not a secure server identity for hosted MCP OAuth. Production ChatGPT/Claude OAuth requires a separate server-backed identity and consent implementation (for example Supabase Auth plus OAuth 2.1 authorization code with PKCE). This is a later integration phase and is explicitly outside this architecture-only publication.

No live database migration, account conversion, credential migration, Edge Function deployment or production data mutation is implied by this document.

## 11. Delivery phases and completion criteria

### Phase A — architecture and repository contract
- Two-model responsibility split and three-mechanism separation documented.
- Native and external execution flows defined.
- Operator schema, allowlist, sequential execution and direct fallback specified.
- Native browser domain adapter wired into the existing QNexusAi module connector, with ACK receipts and per-module operation allowlists.
- Operator adapter now executes validated plans sequentially, stops on first failure and never replays completed operations.
- Shared artifact model and permission semantics specified.
- Large-model primary selection compatibility guaranteed.
- No production database changes.

### Phase B — domain adapters
- Full server-side remote adapters for Notebook, Open Lab, Studio runtime, Puzzle lifecycle, connector administration and runtime. The current browser adapter is native-browser-only; MCP does not proxy into an open tab.
- Each operation has schema, permission, confirmation, idempotency and evidence contract.
- Unit and integration tests prove the adapter reaches the real module service.

### Phase C — identity and persistence
- Reconcile repository migrations with the active database history.
- Implement server-backed user identity and secure connector vault.
- Apply reviewed migrations only after explicit authorization.
- Preserve existing user data and require users to re-enter secrets where safe migration is impossible.

### Phase D — external-agent production integration
- OAuth 2.1 + PKCE, protected-resource metadata, scopes, client consent, token rotation and revocation.
- MCP compatibility tests with target clients.
- Native QNexusAi operator integration and optional operator service deployment.
- Browser E2E, RLS, ownership, failure, replay and security tests.

### Release rule

A GitHub branch or pull request is a published source-code proposal, not a production deployment. Do not merge or describe the integration as production-ready until the relevant phases and end-to-end tests pass.
