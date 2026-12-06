# QuOLab Nexus MCP interoperability and collaborative AI API

## Core architecture: one shared operator

Native QNexusAi and every authorized external AI integration use **the same operational core, the same small operator model, the same planner, the same versioned contract, the same gateway authorization policy and the same task/provenance model**. Context-specific adapters may differ for native browser actions versus remote MCP operations; they must not create a second operator, duplicate planner or parallel model.

The entry adapters remain distinct because their callers, identities, context and permissions differ:

- Native QNexusAi receives a request from a signed-in QuOLab user. Its large reasoning model handles domain reasoning, coordinates with the shared operator and verifies the resulting work.
- An external AI (Claude, ChatGPT or any other MCP-compatible model/client) connects through the standard MCP interface. It submits a high-level objective or collaboration message. It does not need internal tool names, schemas, parameters or execution sequences.
- Both adapters hand trusted requests to the same operator core. The gateway resolves the authenticated user and grants and validates the operator's plan. Native browser actions are applied through the authenticated browser bridge; remote MCP actions are executed through the existing authorized server-side tool path. Both paths preserve the same policy boundary and evidence requirements.

The shared core is not a one-way command runner. It supports collaboration and iterative work: an external model can submit a task, provide analysis or corrections, request status and review results; QuOLab can execute or revise the work, return progress and evidence, and accept follow-up reasoning. The internal QNexusAi model and the external model can exchange task-scoped context and results through the gateway when the user/client grants permit it. Each model remains responsible for its own reasoning; the operator is the common operational executor.

## MCP is the interoperability standard

Canonical MCP endpoint:
`https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp`

The ecosystem API must remain a standards-compatible MCP server, not a Claude-only or ChatGPT-only API. Any client implementing the supported MCP protocol versions and OAuth authorization flow should be able to discover and use the authorized QuOLab MCP interface. Preserve standard MCP initialization, capability discovery, tools/list, tools/call, resources/list and resources/read behavior, protocol-version negotiation, JSON-RPC error semantics and OAuth protected-resource metadata. Do not require provider-specific headers or proprietary SDKs beyond requirements of the negotiated MCP specification.

MCP is the transport and interoperability contract. It does not require exposing the internal implementation. The intended public/third-party surface is a curated, goal-oriented MCP interface: high-level capabilities and task collaboration tools. Internal tool names, JSON schemas, service URLs, credentials and execution recipes remain inside the trusted gateway/operator boundary. Existing low-level tools may remain available only to explicitly authorized trusted clients that require them; they must not be the default discovery surface for general external AI clients.

## MCP collaboration surface implemented in this branch

The independent branch now adds the following curated MCP tools for OAuth-connected external clients:

- `quolab.nexus.capabilities`: permission-filtered high-level capability discovery.
- `quolab.nexus.task.submit`: natural-language goal submission, bounded context, optional desired format, request/correlation IDs and optional parent task. The caller does not send tool names, schemas, user IDs or execution plans.
- `quolab.nexus.task.get`: owned task state, sanitized result, execution steps and bounded collaboration/evidence timeline.
- `quolab.nexus.task.message`: task-scoped analysis, review, correction, context or follow-up message with authenticated participant provenance.
- `quolab.nexus.task.cancel`: owner/client-scoped cancellation request, checked between gateway execution steps.

External OAuth clients discover only these high-level tools. Their direct attempts to call the internal tool catalog are rejected. The capability resource is also filtered to high-level module names and descriptions. The first-party authenticated QuOLab session retains its existing tool surface. Task records and events are scoped to both authenticated user and OAuth client; task IDs are the durable operator job IDs.

Follow-up submission can name a parent task. The gateway verifies ownership, reads the bounded collaboration history, passes it as untrusted context to the same shared operator, creates a child job and records the follow-up on the parent. Analysis/review/correction messages are stored as attributed events; they do not execute by themselves. A correction is executed only when a subsequent task submission asks the shared operator to apply it.

The gateway resolves the live internal catalog and filters it by the authenticated OAuth grants. It validates the operator plan and every step against the current JSON schema, then executes through the existing authenticated `callTool` path. Execution evidence and model-authored collaboration messages are stored as different event types. Internal tool names and argument keys are filtered from external task responses. Credential-like strings are redacted from goals, context and stored messages before they reach the operator or task history; correlation/request identifiers are format-checked and screened. External participant IDs in the collaboration timeline are pseudonymized rather than exposing raw OAuth client IDs.

## Separation of identity, permissions and internal details

- Resolve the QuOLab user from the verified bearer token; never accept `user_id` from request content.
- Resolve the OAuth client and its explicit user grant before exposing capabilities or accepting tasks.
- Distinguish caller type from OAuth client identity. The gateway obtains the OAuth `client_id` from the verified JWT through the server-side `nexus_current_oauth_client_id` RPC, then requires a matching active per-user grant. It assigns `internal_qnexusai` or `external_ai` itself; the request body cannot choose caller type.
- Intersect high-level capability grants with account status and the gateway's per-tool authorization checks. Never bypass `canUseTool`, RLS or existing module-level authorization.
- The shared operator receives only the trusted internal tool catalog filtered for that authenticated user and task. The general external MCP surface does not return that catalog.
- Scope task ownership, status, cancellation, follow-up messages, idempotency and result retrieval by user and OAuth client.
- Preserve provenance: record which participant submitted each message, which operator plan/steps ran, which model supplied analysis, and which evidence supports the outcome.
- Redact credentials and sensitive context before model calls and persistence. Never expose service-role keys, operator service keys, provider API keys or user access tokens.
- Destructive, publication, sharing, connector reassignment and other consequential operations retain existing approval requirements.
- Cancellation is checked between steps. Do not claim durable asynchronous execution until a real worker, lease, retry and recovery path is implemented.

## Implementation status and remaining activation work

The canonical endpoint is an existing stateless HTTP MCP gateway. This branch contains the exact source snapshot, the shared operator contract/service, a curated external MCP task facade, durable job/event schema, scoped task collaboration, cancellation checks, idempotency keys and Deno CI checks. The high-level external adapter calls the same `QUOLAB_OPERATOR_URL/v1/operate` service used by native QNexusAi; there is no external-only operator.

The queue currently persists jobs and step evidence, but execution is still performed synchronously by the authenticated gateway request. The migration includes lease/claim/recovery primitives, but a separately running background worker is not yet wired to execute and recover jobs. Therefore the branch must not claim fully asynchronous execution, automatic retry/recovery, resumable MCP sessions or completed cross-client end-to-end validation.

The branch has not been deployed. The migration has not been applied to the live database. The operator service URL/API key and model-provider settings have not been configured or checked. The small model is intentionally not installed or connected yet. Remaining before activation: review and run the migration on a non-production Supabase project, complete an actual worker/recovery path if asynchronous processing is required, run OAuth isolation and full round-trip tests with Claude plus an independent MCP client, verify approvals for consequential operations, and only then connect the model.

## Verification and activation requirements

Before production activation, verify:

- Standard MCP interoperability with at least two independent MCP clients, including Claude and a non-Claude client; do not rely on provider-specific behavior.
- Protocol negotiation, OAuth discovery/authorization, capability filtering and standard JSON-RPC behavior.
- Internal and external requests reach the same operator service/model configuration while preserving distinct authenticated caller identities.
- External discovery does not reveal internal tool names, schemas, parameters, service endpoints or secrets.
- External clients cannot spoof user IDs, permissions, caller type, internal tool lists or execution plans.
- Cross-client/user task isolation, idempotency, cancellation, follow-up correlation and provenance.
- Collaborative round trip: external request → shared operator execution → evidence/result → external analysis/correction → shared operator revision → verified final result/report.
- Every execution step is reauthorized against live tool permissions and schema; destructive actions preserve approval.
- Worker timeout, retry, partial failure and recovery behavior are tested on a non-production environment.

No deployment, production database migration or model installation is authorized by this document.
