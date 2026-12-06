# QuOLab Nexus external AI delegation API

## Architecture rule

External AI systems and native QNexusAi use **one shared operator core and one configured small operational model**. There is no external-only operator, second planner, or duplicated execution engine.

Only the entry adapters differ:

- Native QNexusAi receives a task from a signed-in QuOLab user. Its large reasoning model can plan/reason, delegate bounded operational work to the shared operator, then verify the results.
- An external AI integration receives an objective from an authorized external model. It exposes high-level capabilities and task/result contracts, not the internal MCP tool catalog. The external model does not choose internal tool names, schemas, arguments, or execution sequences. The trusted QuOLab gateway resolves the user's identity and grants, constructs the internal operator request, and submits it to the same shared operator core.

The operator returns a validated internal plan. The trusted gateway validates each step against the authenticated user's actual permissions and existing tool schemas before execution. The operator itself has no execution authority. Results are returned with task state, structured outcomes, and evidence so the calling model can perform domain-level verification.

## Existing gateway (current branch snapshot)

Canonical deployed MCP endpoint:
`https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp`

The existing MCP interface is a low-level ecosystem integration intended for trusted clients that explicitly need tool discovery. It is **not** the intended abstraction for goal-oriented external AI delegation. Do not instruct a general external model to enumerate MCP tools and operate QuOLab one call at a time when it can delegate an objective through the external task adapter.

## External delegation contract (target API; not yet deployed)

- `GET /v1/capabilities`: returns only user-authorized, high-level capability descriptions and supported task categories. It must not return internal tool names, input schemas, service URLs, secrets, or tool invocation recipes.
- `POST /v1/tasks`: accepts `request_id`, a natural-language `goal`, bounded user-provided context, and an optional desired result format. It must reject caller-supplied `user_id`, `allowed_tools`, internal tool names, tool arguments, or execution plans. Identity comes exclusively from the authenticated session/OAuth grant.
- `GET /v1/tasks/{task_id}`: returns status and the caller-owned task result only.
- `POST /v1/tasks/{task_id}/cancel`: requests cancellation of a caller-owned task.

The adapter maps the authorized objective to the shared operator protocol with `caller_type: "external_ai"`. Native QNexusAi uses `caller_type: "internal_qnexusai"`. These values are audit/context labels, not permission grants. Both use the same operator service endpoint, model configuration, planner, and plan validator.

## Authorization and execution invariants

- Resolve the QuOLab user from the verified bearer token; never accept an identity supplied in the request body.
- Resolve the OAuth client and its explicit user grant before exposing capabilities or accepting tasks.
- Intersect high-level capability grants with the user's account status and the gateway's per-tool authorization checks. The external adapter must not bypass `canUseTool` or RLS.
- The shared operator receives only the trusted internal tool catalog filtered for that user and request. That catalog is never returned to the external model.
- Keep task ownership scoped by user and OAuth client. Status, cancellation, idempotency, and result retrieval must enforce the same ownership.
- Redact credentials and sensitive context before operator/model calls and before persistence.
- Validate every operator plan and every tool argument at the gateway. The operator cannot execute tools directly.
- Destructive, publication, sharing, connector reassignment, or other consequential operations retain their existing approval requirements.
- Cancellation must be checked between steps; a durable queue must not claim asynchronous execution until a real worker and lease/retry path are implemented.

## Status

This document specifies the intended external delegation boundary. The external capability/task adapter is **not yet implemented or deployed**. The current MCP endpoint still exposes low-level tools to authorized MCP clients, and the current operator execute flow still expects an internal allowed-tool list. Do not represent goal-oriented external delegation as production-ready until the adapter, ownership checks, tests, and worker lifecycle are implemented and verified.
