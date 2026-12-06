# QuOLab Nexus MCP interoperability and collaborative AI API

## Core architecture: one shared operator

Native QNexusAi and every authorized external AI integration use **the same operational core, the same small operator model, the same planner, the same execution engine, the same policy checks and the same task lifecycle**. Do not create an external-only operator, duplicate planner, separate execution engine or parallel tool implementation.

The entry adapters remain distinct because their callers, identities, context and permissions differ:

- Native QNexusAi receives a request from a signed-in QuOLab user. Its large reasoning model handles domain reasoning, coordinates with the shared operator and verifies the resulting work.
- An external AI (Claude, ChatGPT or any other MCP-compatible model/client) connects through the standard MCP interface. It submits a high-level objective or collaboration message. It does not need internal tool names, schemas, parameters or execution sequences.
- Both adapters hand trusted requests to the same operator core. The gateway resolves the authenticated user and grants, builds the internal tool catalog, validates the operator's plan, executes authorized steps and records evidence.

The shared core is not a one-way command runner. It supports collaboration and iterative work: an external model can submit a task, provide analysis or corrections, request status and review results; QuOLab can execute or revise the work, return progress and evidence, and accept follow-up reasoning. The internal QNexusAi model and the external model can exchange task-scoped context and results through the gateway when the user/client grants permit it. Each model remains responsible for its own reasoning; the operator is the common operational executor.

## MCP is the interoperability standard

Canonical MCP endpoint:
`https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp`

The ecosystem API must remain a standards-compatible MCP server, not a Claude-only or ChatGPT-only API. Any client implementing the supported MCP protocol versions and OAuth authorization flow should be able to discover and use the authorized QuOLab MCP interface. Preserve standard MCP initialization, capability discovery, tools/list, tools/call, resources/list and resources/read behavior, protocol-version negotiation, JSON-RPC error semantics and OAuth protected-resource metadata. Do not require provider-specific headers or proprietary SDKs beyond requirements of the negotiated MCP specification.

MCP is the transport and interoperability contract. It does not require exposing the internal implementation. The intended public/third-party surface is a curated, goal-oriented MCP interface: high-level capabilities and task collaboration tools. Internal tool names, JSON schemas, service URLs, credentials and execution recipes remain inside the trusted gateway/operator boundary. Existing low-level tools may remain available only to explicitly authorized trusted clients that require them; they must not be the default discovery surface for general external AI clients.

## MCP collaboration surface (target)

The standard MCP `tools/list` surface for general external clients should expose high-level operations equivalent to:

- Discover ecosystem capabilities and task types, with permission-filtered descriptions.
- Submit a task using a natural-language goal, request ID, bounded context and optional desired result format. The caller must not supply user identity, internal tool names, tool schemas, arguments or an execution plan.
- Add a task-scoped analysis, review, correction proposal or supplementary context to an existing task.
- Read task status, progress, result, verification evidence and sanitized execution history.
- Request cancellation of a task owned by the authenticated user/client.
- Continue a collaboration round by submitting follow-up instructions against the same task, preserving correlation and provenance.

These are conceptual MCP tool contracts; exact names and schemas must be versioned and tested before activation. The external model receives task IDs, high-level states, structured results and evidence references, not raw internal execution instructions. A capability resource may also be exposed through standard MCP resources.

## Collaboration lifecycle

1. The external MCP client authenticates using the supported OAuth flow and discovers only capabilities granted to that client/user.
2. It submits an objective or a task-scoped analysis. The gateway binds the request to the authenticated user and OAuth client; body-supplied identity is rejected.
3. The gateway builds the internal request from the trusted live catalog and sends it to the one shared operator core.
4. The core proposes a bounded plan. The gateway validates permissions and every argument against live tool schemas before executing through existing authorized tool paths.
5. QuOLab returns progress, structured results and evidence. The external model can independently analyze the result, identify a defect or request a change.
6. A follow-up is attached to the same task/correlation chain. The shared operator can plan and execute the correction under the same authorization and approval rules.
7. The cycle repeats until the requested acceptance criteria are evidenced. The external model can prepare an analysis/report from the verified final result; the gateway must distinguish model commentary from facts established by execution evidence.

Claude is one compatible external participant, not a special case. The same flow must work for any MCP-compatible AI client.

## Separation of identity, permissions and internal details

- Resolve the QuOLab user from the verified bearer token; never accept `user_id` from request content.
- Resolve the OAuth client and its explicit user grant before exposing capabilities or accepting tasks.
- Distinguish caller type from OAuth client identity. An OAuth client ID alone must not be treated as proof that a request is native QNexusAi or external AI; classify trusted entry paths using server-side registration/configuration.
- Intersect high-level capability grants with account status and the gateway's per-tool authorization checks. Never bypass `canUseTool`, RLS or existing module-level authorization.
- The shared operator receives only the trusted internal tool catalog filtered for that authenticated user and task. The general external MCP surface does not return that catalog.
- Scope task ownership, status, cancellation, follow-up messages, idempotency and result retrieval by user and OAuth client.
- Preserve provenance: record which participant submitted each message, which operator plan/steps ran, which model supplied analysis, and which evidence supports the outcome.
- Redact credentials and sensitive context before model calls and persistence. Never expose service-role keys, operator service keys, provider API keys or user access tokens.
- Destructive, publication, sharing, connector reassignment and other consequential operations retain existing approval requirements.
- Cancellation is checked between steps. Do not claim durable asynchronous execution until a real worker, lease, retry and recovery path is implemented.

## Existing implementation and current status

The canonical endpoint is an existing stateless HTTP MCP gateway with OAuth-protected access and a broad set of existing ecosystem tools. The current source snapshot is stored in this branch at `supabase/functions/quolab-nexus-mcp/index.ts`. It currently exposes low-level tools through MCP `tools/list`; this is standards-based connectivity, but it is not yet the intended curated collaboration surface for general external AI clients.

The branch contains a shared operator contract and operator service. The service is one planner endpoint for requests tagged as internal or external. The current branch still needs a fully implemented MCP collaboration adapter, server-side caller classification, task-scoped message/follow-up storage, result/provenance exchange, and integration tests proving both entry paths reach the same operator instance. Do not claim these collaboration capabilities are deployed or production-ready.

The external MCP facade must not create a second operator. It must call the exact same shared operator endpoint and use the same model configuration as native QNexusAi. Installing/configuring the small model remains the final activation step, after code, authorization, protocol and lifecycle tests.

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
